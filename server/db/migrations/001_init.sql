-- Onboarding case reviewer schema (PostgreSQL 14+).
-- Three concerns are kept in separate tables on purpose:
--   recommendations = what the AI proposed (after policy checks)
--   decisions       = who or what had the authority to decide
--   actions         = what was actually executed

CREATE SEQUENCE case_reference_seq START 1001;

CREATE TABLE cases (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference   text NOT NULL UNIQUE DEFAULT 'ONB-' || nextval('case_reference_seq'),
  sample_key  text UNIQUE,
  status      text NOT NULL DEFAULT 'new' CHECK (status IN
                ('new','in_review','awaiting_human','approved','rejected','info_requested','review_failed')),
  data        jsonb NOT NULL CHECK (data->>'synthetic' = 'true'),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE workflow_runs (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id        uuid NOT NULL REFERENCES cases(id),
  autonomy_mode  text NOT NULL CHECK (autonomy_mode IN ('human_approval','human_on_exception')),
  status         text NOT NULL DEFAULT 'running' CHECK (status IN
                   ('running','awaiting_human','completed','failed','superseded')),
  stage          text NOT NULL DEFAULT 'intake',
  case_snapshot  jsonb NOT NULL,           -- exactly what the agents reviewed
  provider       text NOT NULL,
  model          text NOT NULL,
  failure_reason text,
  started_at     timestamptz NOT NULL DEFAULT now(),
  finished_at    timestamptz
);
CREATE INDEX workflow_runs_case_idx ON workflow_runs (case_id, started_at DESC);
-- The database, not just the API, guarantees one live run per case.
CREATE UNIQUE INDEX one_active_run_per_case ON workflow_runs (case_id)
  WHERE status IN ('running','awaiting_human');

CREATE TABLE agent_executions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seq           bigserial NOT NULL,
  run_id        uuid NOT NULL REFERENCES workflow_runs(id),
  agent_id      text NOT NULL,
  pass          int  NOT NULL,             -- >1 after a clarification loop
  attempt       int  NOT NULL,             -- >1 after a retry
  status        text NOT NULL CHECK (status IN ('succeeded','failed')),
  input         jsonb NOT NULL,
  output        jsonb,
  error_kind    text,
  error         text,
  duration_ms   int  NOT NULL,
  input_tokens  int,
  output_tokens int,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (run_id, agent_id, pass, attempt)
);

CREATE TABLE findings (
  id           bigserial PRIMARY KEY,
  run_id       uuid NOT NULL REFERENCES workflow_runs(id),
  execution_id uuid NOT NULL REFERENCES agent_executions(id),
  agent_id     text NOT NULL,
  pass         int  NOT NULL,
  finding_id   text NOT NULL,
  severity     text NOT NULL CHECK (severity IN ('info','low','medium','high','critical')),
  title        text NOT NULL,
  detail       text NOT NULL,
  UNIQUE (execution_id, finding_id)
);
CREATE INDEX findings_run_idx ON findings (run_id);

CREATE TABLE recommendations (
  run_id      uuid PRIMARY KEY REFERENCES workflow_runs(id),
  outcome     text NOT NULL CHECK (outcome IN ('approve','reject','refer')),
  confidence  double precision NOT NULL CHECK (confidence BETWEEN 0 AND 1),
  source      text NOT NULL CHECK (source IN ('agent','fallback')),
  report      jsonb NOT NULL,              -- the agent's own proposal, before overrides
  overrides   jsonb NOT NULL,
  exceptions  jsonb NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE decisions (
  run_id      uuid PRIMARY KEY REFERENCES workflow_runs(id),  -- at most one decision per run
  outcome     text NOT NULL CHECK (outcome IN ('approve','reject','request_information')),
  authority   text NOT NULL CHECK (authority IN ('human','policy')),
  decided_by  text NOT NULL,
  comment     text NOT NULL DEFAULT '',
  agrees_with_recommendation boolean NOT NULL,
  decided_at  timestamptz NOT NULL DEFAULT now(),
  -- Autonomy boundary: policy may only ever finalise approvals.
  CHECK (authority = 'human' OR outcome = 'approve')
);

CREATE TABLE actions (
  run_id      uuid PRIMARY KEY REFERENCES decisions(run_id),  -- no action without a decision, never twice
  type        text NOT NULL CHECK (type IN ('OPEN_ACCOUNT','SEND_DECLINE_NOTICE','REQUEST_INFORMATION')),
  status      text NOT NULL DEFAULT 'simulated' CHECK (status = 'simulated'),
  detail      text NOT NULL,
  executed_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE trace_events (
  seq        bigserial PRIMARY KEY,
  run_id     uuid NOT NULL REFERENCES workflow_runs(id),
  type       text NOT NULL,
  actor      text NOT NULL,
  message    text NOT NULL,
  data       jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX trace_events_run_idx ON trace_events (run_id, seq);

-- The audit trail is append-only.
CREATE FUNCTION forbid_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
END $$;
CREATE TRIGGER trace_events_append_only BEFORE UPDATE OR DELETE ON trace_events
  FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER decisions_append_only BEFORE UPDATE OR DELETE ON decisions
  FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER agent_executions_append_only BEFORE UPDATE OR DELETE ON agent_executions
  FOR EACH ROW EXECUTE FUNCTION forbid_change();
