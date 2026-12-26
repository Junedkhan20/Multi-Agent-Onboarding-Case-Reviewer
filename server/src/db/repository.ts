import {
  type AgentExecution,
  type AgentFinding,
  type AgentId,
  type AutonomyMetrics,
  type AutonomyMode,
  type CaseDetail,
  type CaseStatus,
  type CaseSummary,
  type Decision,
  type ExecutedAction,
  FINAL_CASE_STATUSES,
  type Finding,
  OnboardingCaseData,
  type Recommendation,
  type RunDetail,
  type RunSummary,
  type TraceEvent,
  type TraceEventType,
  type WorkflowStage,
} from '@onboarding/shared';
import { conflict, notFound } from '../errors';
import { actionFor } from '../workflow/actions';
import { statusFor } from '../workflow/state-machine';
import { type Database, isUniqueViolation, type Queryable } from './client';

const CASE_COLUMNS = `id, reference, data->>'title' AS title, data->'customer'->>'fullName' AS "applicantName",
  status, sample_key IS NOT NULL AS "isSample", created_at AS "createdAt", updated_at AS "updatedAt"`;
const RUN_COLUMNS = `id, case_id AS "caseId", autonomy_mode AS "autonomyMode", status, stage, provider, model,
  failure_reason AS "failureReason", started_at AS "startedAt", finished_at AS "finishedAt"`;

export interface NewTraceEvent {
  type: TraceEventType;
  actor: string;
  message: string;
  data?: Record<string, unknown>;
}

export interface NewExecution {
  agentId: AgentId;
  pass: number;
  attempt: number;
  input: unknown;
  output: unknown;
  errorKind: string | null;
  error: string | null;
  durationMs: number;
  usage: { inputTokens: number; outputTokens: number } | null;
  /** Stored only for accepted outputs. */
  findings: Finding[];
}

export interface NewDecision {
  outcome: Decision['outcome'];
  authority: Decision['authority'];
  decidedBy: string;
  comment: string;
  agreesWithRecommendation: boolean;
}

const CASE_STATUS_AFTER: Record<Decision['outcome'], CaseStatus> = {
  approve: 'approved',
  reject: 'rejected',
  request_information: 'info_requested',
};

export function createRepository(db: Database) {
  const addTrace = (tx: Queryable, runId: string, event: NewTraceEvent) =>
    tx.query('INSERT INTO trace_events (run_id, type, actor, message, data) VALUES ($1,$2,$3,$4,$5::jsonb)', [
      runId,
      event.type,
      event.actor,
      event.message,
      JSON.stringify(event.data ?? {}),
    ]);

  const setCaseStatus = (tx: Queryable, caseId: string, status: CaseStatus) =>
    tx.query('UPDATE cases SET status = $2, updated_at = now() WHERE id = $1', [caseId, status]);

  /** Locks the case so that edits, new runs and decisions on it happen one at a time. */
  async function lockCase(tx: Queryable, id: string) {
    const { rows } = await tx.query<{ status: CaseStatus; data: OnboardingCaseData }>(
      'SELECT status, data FROM cases WHERE id = $1 FOR UPDATE',
      [id],
    );
    if (!rows[0]) throw notFound('The case');
    return rows[0];
  }

  async function supersedeWaitingRun(tx: Queryable, caseId: string, reason: string) {
    const { rows } = await tx.query<{ id: string }>(
      `UPDATE workflow_runs SET status = 'superseded', finished_at = now()
       WHERE case_id = $1 AND status = 'awaiting_human' RETURNING id`,
      [caseId],
    );
    for (const { id } of rows) {
      await addTrace(tx, id, { type: 'run_terminated', actor: 'supervisor', message: `Superseded: ${reason}` });
    }
  }

  const assertEditable = (status: CaseStatus) => {
    if (FINAL_CASE_STATUSES.includes(status)) throw conflict('This case already has a final decision.');
    if (status === 'in_review') throw conflict('This case is being reviewed. Wait for the review to finish.');
  };

  return {
    ping: () => db.query('SELECT 1'),

    async listCases(): Promise<CaseSummary[]> {
      const { rows } = await db.query<CaseSummary>(
        `SELECT ${CASE_COLUMNS} FROM cases ORDER BY sample_key NULLS FIRST, created_at DESC LIMIT 500`,
      );
      return rows;
    },

    async getCase(id: string): Promise<CaseDetail> {
      const [cases, runs] = await Promise.all([
        db.query<Omit<CaseDetail, 'runs'>>(`SELECT ${CASE_COLUMNS}, data FROM cases WHERE id = $1`, [id]),
        db.query<RunSummary>(`SELECT ${RUN_COLUMNS} FROM workflow_runs WHERE case_id = $1 ORDER BY started_at DESC`, [id]),
      ]);
      const found = cases.rows[0];
      if (!found) throw notFound('The case');
      // jsonb does not keep key order; parsing restores the order of the schema.
      return { ...found, data: OnboardingCaseData.parse(found.data), runs: runs.rows };
    },

    async createCase(data: OnboardingCaseData): Promise<string> {
      const { rows } = await db.query<{ id: string }>('INSERT INTO cases (data) VALUES ($1::jsonb) RETURNING id', [
        JSON.stringify(data),
      ]);
      return rows[0]!.id;
    },

    async updateCase(id: string, data: OnboardingCaseData): Promise<void> {
      await db.transaction(async (tx) => {
        assertEditable((await lockCase(tx, id)).status);
        // A pending recommendation was based on the old data, so nobody may act on it.
        await supersedeWaitingRun(tx, id, 'the case data changed');
        await tx.query(`UPDATE cases SET data = $2::jsonb, status = 'new', updated_at = now() WHERE id = $1`, [
          id,
          JSON.stringify(data),
        ]);
      });
    },

    async startRun(caseId: string, mode: AutonomyMode, provider: { name: string; model: string }) {
      try {
        return await db.transaction(async (tx) => {
          const { status, data } = await lockCase(tx, caseId);
          assertEditable(status);
          await supersedeWaitingRun(tx, caseId, 'a new review was started');
          const { rows } = await tx.query<{ id: string }>(
            `INSERT INTO workflow_runs (case_id, autonomy_mode, case_snapshot, provider, model)
             VALUES ($1,$2,$3::jsonb,$4,$5) RETURNING id`,
            [caseId, mode, JSON.stringify(data), provider.name, provider.model],
          );
          await setCaseStatus(tx, caseId, 'in_review');
          return { runId: rows[0]!.id, data };
        });
      } catch (error) {
        if (isUniqueViolation(error)) throw conflict('A review of this case is already running.');
        throw error;
      }
    },

    trace: async (runId: string, event: NewTraceEvent): Promise<void> => {
      await addTrace(db, runId, event);
    },

    /** Compare-and-set on the stage: a run that something else ended cannot be moved. */
    async moveStage(runId: string, from: WorkflowStage, to: WorkflowStage, failureReason: string | null = null) {
      await db.transaction(async (tx) => {
        const status = statusFor(to);
        const ended = status === 'failed' || status === 'completed';
        const { rows } = await tx.query<{ case_id: string }>(
          `UPDATE workflow_runs SET stage = $3, status = $4, failure_reason = $5,
             finished_at = CASE WHEN $6::boolean THEN now() ELSE finished_at END
           WHERE id = $1 AND stage = $2 AND status = 'running' RETURNING case_id`,
          [runId, from, to, status, failureReason, ended],
        );
        if (!rows[0]) throw new Error(`Run ${runId} is no longer in stage ${from}`);
        if (status === 'awaiting_human') await setCaseStatus(tx, rows[0].case_id, 'awaiting_human');
        if (status === 'failed') await setCaseStatus(tx, rows[0].case_id, 'review_failed');
        await addTrace(tx, runId, {
          type: 'stage_changed',
          actor: 'supervisor',
          message: `${from} → ${to}`.replaceAll('_', ' '),
          data: { from, to },
        });
      });
    },

    async saveExecution(runId: string, execution: NewExecution): Promise<void> {
      await db.transaction(async (tx) => {
        const { rows } = await tx.query<{ id: string }>(
          `INSERT INTO agent_executions (run_id, agent_id, pass, attempt, status, input, output, error_kind, error,
             duration_ms, input_tokens, output_tokens)
           VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8,$9,$10,$11,$12) RETURNING id`,
          [
            runId,
            execution.agentId,
            execution.pass,
            execution.attempt,
            execution.error === null ? 'succeeded' : 'failed',
            JSON.stringify(execution.input),
            execution.output === undefined ? null : JSON.stringify(execution.output),
            execution.errorKind,
            execution.error,
            execution.durationMs,
            execution.usage?.inputTokens ?? null,
            execution.usage?.outputTokens ?? null,
          ],
        );
        for (const finding of execution.findings) {
          await tx.query(
            `INSERT INTO findings (run_id, execution_id, agent_id, pass, finding_id, severity, title, detail)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
            [runId, rows[0]!.id, execution.agentId, execution.pass, finding.id, finding.severity, finding.title, finding.detail],
          );
        }
      });
    },

    async saveRecommendation(runId: string, recommendation: Recommendation): Promise<void> {
      await db.query(
        `INSERT INTO recommendations (run_id, outcome, confidence, source, report, overrides, exceptions)
         VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb)`,
        [
          runId,
          recommendation.outcome,
          recommendation.confidence,
          recommendation.source,
          JSON.stringify(recommendation.report),
          JSON.stringify(recommendation.overrides),
          JSON.stringify(recommendation.exceptions),
        ],
      );
    },

    /**
     * Decision, action, run status and case status commit together or not at all.
     * `from` makes it a compare-and-set, so two reviewers cannot both decide.
     */
    async finalise(runId: string, from: 'awaiting_human' | 'autonomy_gate', decision: NewDecision): Promise<void> {
      await db.transaction(async (tx) => {
        const { rows } = await tx.query<{ case_id: string }>(
          `UPDATE workflow_runs SET status = 'completed', stage = 'completed', finished_at = now()
           WHERE id = $1 AND stage = $2 AND status IN ('running','awaiting_human') RETURNING case_id`,
          [runId, from],
        );
        if (!rows[0]) throw conflict('This review is no longer waiting for a decision.');
        await tx.query(
          `INSERT INTO decisions (run_id, outcome, authority, decided_by, comment, agrees_with_recommendation)
           VALUES ($1,$2,$3,$4,$5,$6)`,
          [runId, decision.outcome, decision.authority, decision.decidedBy, decision.comment, decision.agreesWithRecommendation],
        );
        const action = actionFor(decision.outcome);
        await tx.query('INSERT INTO actions (run_id, type, detail) VALUES ($1,$2,$3)', [runId, action.type, action.detail]);
        await setCaseStatus(tx, rows[0].case_id, CASE_STATUS_AFTER[decision.outcome]);
        if (decision.authority === 'human') {
          await addTrace(tx, runId, {
            type: 'human_decision',
            actor: decision.decidedBy,
            message: `Decided: ${decision.outcome.replaceAll('_', ' ')}`,
            data: { comment: decision.comment, agreesWithRecommendation: decision.agreesWithRecommendation },
          });
        }
        await addTrace(tx, runId, { type: 'action_executed', actor: 'action executor', message: action.detail, data: { type: action.type } });
        await addTrace(tx, runId, { type: 'run_terminated', actor: 'supervisor', message: 'Completed with a decision' });
      });
    },

    async getRun(id: string): Promise<RunDetail> {
      const run = await db.query<RunSummary>(`SELECT ${RUN_COLUMNS} FROM workflow_runs WHERE id = $1`, [id]);
      if (!run.rows[0]) throw notFound('The review');
      const [executions, findings, recommendation, decision, action, trace] = await Promise.all([
        db.query<AgentExecution>(
          `SELECT id, agent_id AS "agentId", pass, attempt, status, input, output, error_kind AS "errorKind", error,
             duration_ms AS "durationMs", input_tokens AS "inputTokens", output_tokens AS "outputTokens"
           FROM agent_executions WHERE run_id = $1 ORDER BY seq`,
          [id],
        ),
        // Only the latest pass of each agent counts; earlier passes stay visible in the executions.
        db.query<AgentFinding>(
          `SELECT f.agent_id AS "agentId", f.finding_id AS id, f.severity, f.title, f.detail FROM findings f
           WHERE f.run_id = $1 AND f.pass = (
             SELECT max(e.pass) FROM agent_executions e
             WHERE e.run_id = $1 AND e.agent_id = f.agent_id AND e.status = 'succeeded')
           ORDER BY f.id`,
          [id],
        ),
        db.query<Recommendation>(
          'SELECT outcome, confidence, source, report, overrides, exceptions FROM recommendations WHERE run_id = $1',
          [id],
        ),
        db.query<Decision>(
          `SELECT outcome, authority, decided_by AS "decidedBy", comment,
             agrees_with_recommendation AS "agreesWithRecommendation", decided_at AS "decidedAt"
           FROM decisions WHERE run_id = $1`,
          [id],
        ),
        db.query<ExecutedAction>(
          'SELECT type, status, detail, executed_at AS "executedAt" FROM actions WHERE run_id = $1',
          [id],
        ),
        db.query<Omit<TraceEvent, 'seq'> & { seq: string | number }>(
          `SELECT seq, type, actor, message, data, created_at AS "createdAt" FROM trace_events WHERE run_id = $1 ORDER BY seq`,
          [id],
        ),
      ]);
      return {
        ...run.rows[0],
        executions: executions.rows,
        findings: findings.rows,
        recommendation: recommendation.rows[0] ?? null,
        decision: decision.rows[0] ?? null,
        action: action.rows[0] ?? null,
        // bigint columns arrive as strings from node-postgres
        trace: trace.rows.map((event) => ({ ...event, seq: Number(event.seq) })),
      };
    },

    /** Ends runs orphaned by a crash or restart, so their cases can be reviewed again. */
    async recoverInterruptedRuns(): Promise<number> {
      return db.transaction(async (tx) => {
        const { rows } = await tx.query<{ id: string; case_id: string }>(
          `UPDATE workflow_runs SET status = 'failed', stage = 'failed', finished_at = now(),
             failure_reason = 'The server stopped during this review'
           WHERE status = 'running' RETURNING id, case_id`,
        );
        for (const run of rows) {
          await setCaseStatus(tx, run.case_id, 'review_failed');
          await addTrace(tx, run.id, {
            type: 'run_terminated',
            actor: 'supervisor',
            message: 'Failed: the server stopped during this review',
          });
        }
        return rows.length;
      });
    },

    async metrics(): Promise<AutonomyMetrics> {
      const { rows } = await db.query<Record<'human' | 'agreed' | 'automatic' | 'unsafe', number>>(
        `SELECT count(*) FILTER (WHERE d.authority = 'human')::int AS human,
                count(*) FILTER (WHERE d.authority = 'human' AND d.agrees_with_recommendation)::int AS agreed,
                count(*) FILTER (WHERE d.authority = 'policy')::int AS automatic,
                count(*) FILTER (WHERE d.authority = 'human' AND r.exceptions = '[]'::jsonb AND d.outcome <> 'approve')::int AS unsafe
         FROM decisions d JOIN recommendations r USING (run_id)`,
      );
      const { human, agreed, automatic, unsafe } = rows[0]!;
      return {
        humanDecisions: human,
        agreements: agreed,
        agreementRate: human ? agreed / human : null,
        automaticApprovals: automatic,
        unsafeAutoApprovals: unsafe,
      };
    },
  };
}
export type Repository = ReturnType<typeof createRepository>;
