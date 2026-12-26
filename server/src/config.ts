import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

export const REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url));

const flag = z.enum(['true', 'false']).transform((value) => value === 'true');
const positiveInt = z.coerce.number().int().positive();

const Env = z.object({
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required (copy .env.example to .env)'),
  HOST: z.string().default('127.0.0.1'),
  PORT: positiveInt.default(4000),
  AI_PROVIDER: z.enum(['auto', 'mock', 'anthropic']).default('auto'),
  ANTHROPIC_API_KEY: z.string().default(''),
  ANTHROPIC_MODEL: z.string().min(1).default('claude-opus-5-6'),
  AGENT_MAX_ATTEMPTS: positiveInt.max(5).default(3),
  AGENT_TIMEOUT_MS: positiveInt.default(60_000),
  AGENT_RETRY_BASE_MS: z.coerce.number().int().nonnegative().default(400),
  WORKFLOW_TIMEOUT_MS: positiveInt.default(240_000),
  WORKFLOW_MAX_EXECUTIONS: positiveInt.default(16),
  AUTO_APPROVE_MIN_CONFIDENCE: z.coerce.number().min(0.5).max(1).default(0.85),
  ALLOW_FAULT_INJECTION: flag.default(false),
});
export type Config = z.infer<typeof Env>;

/** The subset the supervisor needs. Kept separate so tests can pass it directly. */
export type WorkflowLimits = Pick<
  Config,
  | 'AGENT_MAX_ATTEMPTS'
  | 'AGENT_TIMEOUT_MS'
  | 'AGENT_RETRY_BASE_MS'
  | 'WORKFLOW_TIMEOUT_MS'
  | 'WORKFLOW_MAX_EXECUTIONS'
  | 'AUTO_APPROVE_MIN_CONFIDENCE'
>;

export function loadConfig(): Config {
  const envFile = `${REPO_ROOT}.env`;
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const parsed = Env.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(`Invalid configuration:\n${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}
