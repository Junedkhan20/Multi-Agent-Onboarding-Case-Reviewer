import { existsSync } from 'node:fs';
import express, { type ErrorRequestHandler, type Express } from 'express';
import { z } from 'zod';
import { type ApiError, type AppConfig, HumanDecisionRequest, OnboardingCaseData, StartRunRequest } from '@onboarding/shared';
import { AGENT_DESCRIPTORS } from './agents';
import { type Config, REPO_ROOT } from './config';
import type { Repository } from './db/repository';
import { AppError, notFound } from './errors';
import type { ReasoningProvider } from './providers/types';
import { agreesWith, humanDecisionBlocked } from './workflow/policy';
import type { Supervisor } from './workflow/supervisor';

export interface AppDependencies {
  repository: Repository;
  supervisor: Supervisor;
  provider: ReasoningProvider;
  config: Pick<Config, 'ALLOW_FAULT_INJECTION' | 'AUTO_APPROVE_MIN_CONFIDENCE'>;
  /** Folder with the built UI. */
  webRoot?: string;
}

const Id = z.uuid();
/** An id that is not a UUID cannot exist, so it is a 404 and never reaches SQL. */
const parseId = (value: unknown, what: string): string => {
  const parsed = Id.safeParse(value);
  if (!parsed.success) throw notFound(what);
  return parsed.data;
};

export function createApp({ repository, supervisor, provider, config, webRoot = `${REPO_ROOT}web/dist` }: AppDependencies): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:",
    });
    next();
  });
  app.use('/api', express.json({ limit: '256kb' }));

  app.get('/api/health', async (_req, res) => {
    await repository.ping();
    res.json({ status: 'ok' });
  });

  app.get('/api/config', (_req, res) => {
    const body: AppConfig = {
      provider: provider.name,
      model: provider.model,
      faultInjection: config.ALLOW_FAULT_INJECTION,
      autoApproveMinConfidence: config.AUTO_APPROVE_MIN_CONFIDENCE,
      agents: AGENT_DESCRIPTORS,
    };
    res.json(body);
  });

  app.get('/api/metrics', async (_req, res) => {
    res.json(await repository.metrics());
  });

  app.get('/api/cases', async (_req, res) => {
    res.json(await repository.listCases());
  });

  app.post('/api/cases', async (req, res) => {
    const id = await repository.createCase(OnboardingCaseData.parse(req.body));
    res.status(201).json(await repository.getCase(id));
  });

  app.get('/api/cases/:id', async (req, res) => {
    res.json(await repository.getCase(parseId(req.params.id, 'The case')));
  });

  app.put('/api/cases/:id', async (req, res) => {
    const id = parseId(req.params.id, 'The case');
    await repository.updateCase(id, OnboardingCaseData.parse(req.body));
    res.json(await repository.getCase(id));
  });

  app.post('/api/cases/:id/runs', async (req, res) => {
    const id = parseId(req.params.id, 'The case');
    const { autonomyMode, fault } = StartRunRequest.parse(req.body);
    if (fault && !config.ALLOW_FAULT_INJECTION) {
      throw new AppError(403, 'fault_injection_disabled', 'Fault injection is switched off on this server.');
    }
    const runId = await supervisor.start(id, autonomyMode, fault);
    res.status(202).json({ runId });
  });

  app.get('/api/runs/:id', async (req, res) => {
    res.json(await repository.getRun(parseId(req.params.id, 'The review')));
  });

  app.post('/api/runs/:id/decision', async (req, res) => {
    const id = parseId(req.params.id, 'The review');
    const { outcome, reviewer, comment } = HumanDecisionRequest.parse(req.body);
    const run = await repository.getRun(id);
    if (run.status !== 'awaiting_human' || !run.recommendation) {
      throw new AppError(409, 'conflict', 'This review is not waiting for a decision.');
    }
    const blocked = humanDecisionBlocked(outcome, comment, run.recommendation.outcome, run.findings);
    if (blocked) throw new AppError(422, 'decision_not_allowed', blocked);
    await repository.finalise(id, 'awaiting_human', {
      outcome,
      authority: 'human',
      decidedBy: reviewer,
      comment,
      agreesWithRecommendation: agreesWith(outcome, run.recommendation.outcome),
    });
    res.json(await repository.getRun(id));
  });

  app.use('/api', () => {
    throw new AppError(404, 'not_found', 'This API route does not exist');
  });

  // `npm run build` output, so one process can serve the whole demo.
  if (existsSync(webRoot)) {
    app.use(express.static(webRoot));
    // Pages such as /cases/:id exist only in the browser. A missing file (with a dot) is still a 404.
    app.get(/^[^.]*$/, (_req, res) => res.sendFile('index.html', { root: webRoot }));
  }

  const onError: ErrorRequestHandler = (error: unknown, _req, res, next) => {
    if (res.headersSent) return next(error);
    const send = (status: number, body: ApiError['error']) => res.status(status).json({ error: body } satisfies ApiError);
    if (error instanceof z.ZodError) {
      return send(400, {
        code: 'validation_failed',
        message: 'Some values are missing or not valid.',
        fields: error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
      });
    }
    if (error instanceof AppError) return send(error.status, { code: error.code, message: error.message });
    // body-parser errors: malformed JSON (400) and oversized bodies (413)
    if (error instanceof Error && 'type' in error) {
      if (error.type === 'entity.parse.failed') return send(400, { code: 'invalid_json', message: 'The file or request is not valid JSON.' });
      if (error.type === 'entity.too.large') return send(413, { code: 'too_large', message: 'The case is larger than 256 KB.' });
    }
    console.error('[api] unexpected error:', error);
    return send(500, { code: 'internal_error', message: 'Something went wrong on the server.' });
  };
  app.use(onError);
  return app;
}
