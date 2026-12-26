import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { type AutonomyMode, type FaultInjection, OnboardingCaseData, type RunDetail } from '@onboarding/shared';
import { createApp } from '../src/app';
import { REPO_ROOT, type WorkflowLimits } from '../src/config';
import type { Database, Queryable } from '../src/db/client';
import { migrate, seed } from '../src/db/migrate';
import { createRepository } from '../src/db/repository';
import { createMockProvider } from '../src/providers/mock';
import type { ReasoningProvider } from '../src/providers/types';
import { createSupervisor } from '../src/workflow/supervisor';

export const TODAY = '2026-12-10';

export const LIMITS: WorkflowLimits = {
  AGENT_MAX_ATTEMPTS: 3,
  AGENT_TIMEOUT_MS: 2_000,
  AGENT_RETRY_BASE_MS: 1,
  WORKFLOW_TIMEOUT_MS: 20_000,
  WORKFLOW_MAX_EXECUTIONS: 16,
  AUTO_APPROVE_MIN_CONFIDENCE: 0.85,
};

export function sample(name: string): OnboardingCaseData {
  return OnboardingCaseData.parse(JSON.parse(readFileSync(`${REPO_ROOT}data/samples/${name}.json`, 'utf8')));
}

/** PostgreSQL compiled to WebAssembly: the real schema and SQL, with nothing to install. */
function inMemoryDatabase(): Database {
  const pglite = new PGlite();
  const wrap = (source: Pick<PGlite, 'query'>): Queryable => ({
    query: async <Row>(text: string, params: unknown[] = []) => ({
      // node-postgres takes JSON parameters as strings; PGlite would encode them twice.
      rows: (await source.query<Row>(text, params, { serializers: { 114: String, 3802: String } })).rows,
    }),
  });
  return {
    ...wrap(pglite),
    exec: async (sql) => void (await pglite.exec(sql)),
    transaction: (work) => pglite.transaction((tx) => work(wrap(tx as unknown as PGlite))) as ReturnType<typeof work>,
    close: () => pglite.close(),
  };
}

export async function createDatabase(): Promise<Database> {
  const db = inMemoryDatabase();
  await migrate(db);
  await seed(db);
  return db;
}

export interface HarnessOptions {
  provider?: ReasoningProvider;
  limits?: Partial<WorkflowLimits>;
  allowFaults?: boolean;
}

/** Wires the real application. Starting a database is slow, so tests in one file share it. */
export function createHarness(db: Database, options: HarnessOptions = {}) {
  const repository = createRepository(db);
  const provider = options.provider ?? createMockProvider();
  const limits = { ...LIMITS, ...options.limits };
  const supervisor = createSupervisor({ repository, provider, limits, today: () => TODAY });
  const app = createApp({
    repository,
    supervisor,
    provider,
    config: { ALLOW_FAULT_INJECTION: options.allowFaults ?? true, AUTO_APPROVE_MIN_CONFIDENCE: 0.85 },
  });
  return {
    db,
    repository,
    supervisor,
    app,
    async review(data: OnboardingCaseData, mode: AutonomyMode = 'human_on_exception', fault?: FaultInjection): Promise<RunDetail> {
      const caseId = await repository.createCase(data);
      const runId = await supervisor.start(caseId, mode, fault);
      await supervisor.idle();
      return repository.getRun(runId);
    },
  };
}
export type Harness = ReturnType<typeof createHarness>;
