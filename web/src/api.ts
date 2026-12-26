import type {
  ApiError,
  AppConfig,
  AutonomyMetrics,
  CaseDetail,
  CaseSummary,
  HumanDecisionRequest,
  OnboardingCaseData,
  RunDetail,
  StartRunRequest,
} from '@onboarding/shared';

export type FieldErrors = Record<string, string>;

export class RequestError extends Error {
  readonly fields: FieldErrors;
  constructor(message: string, fields: FieldErrors = {}) {
    super(message);
    this.fields = fields;
  }
}

async function call<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    });
  } catch {
    throw new RequestError('The server cannot be reached. Check that it is running.');
  }
  // A proxy in front of a stopped server answers with something other than JSON.
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = (payload as ApiError | null)?.error;
    throw new RequestError(
      error?.message ?? `The server is not available (status ${response.status}).`,
      Object.fromEntries((error?.fields ?? []).map((field) => [field.path, field.message])),
    );
  }
  return payload as T;
}

export const api = {
  config: () => call<AppConfig>('/config'),
  metrics: () => call<AutonomyMetrics>('/metrics'),
  cases: () => call<CaseSummary[]>('/cases'),
  case: (id: string) => call<CaseDetail>(`/cases/${id}`),
  createCase: (data: OnboardingCaseData) => call<CaseDetail>('/cases', 'POST', data),
  updateCase: (id: string, data: OnboardingCaseData) => call<CaseDetail>(`/cases/${id}`, 'PUT', data),
  startRun: (caseId: string, body: StartRunRequest) => call<{ runId: string }>(`/cases/${caseId}/runs`, 'POST', body),
  run: (id: string) => call<RunDetail>(`/runs/${id}`),
  decide: (runId: string, body: HumanDecisionRequest) => call<RunDetail>(`/runs/${runId}/decision`, 'POST', body),
};

export const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : 'Something went wrong.';
