import type { AgentId, RunDetail, TraceEventType } from '@onboarding/shared';
import type { Tone } from '../../lib/format';

export interface AgentView {
  state: { label: string; tone: Tone; working: boolean };
  executions: RunDetail['executions'];
  findings: RunDetail['findings'];
  output: { summary?: string; confidence?: number } | null;
}

/** Everything the UI shows about one agent, derived from the stored run. */
export function viewAgent(run: RunDetail, agentId: AgentId): AgentView {
  const executions = run.executions.filter((execution) => execution.agentId === agentId);
  const accepted = executions.filter((execution) => execution.status === 'succeeded').at(-1);
  return {
    state: { working: false, ...stateOf(run, agentId, executions) },
    executions,
    findings: run.findings.filter((finding) => finding.agentId === agentId),
    output: (accepted?.output as AgentView['output'] | undefined) ?? null,
  };
}

function stateOf(run: RunDetail, agentId: AgentId, executions: RunDetail['executions']): { label: string; tone: Tone; working?: boolean } {
  const last = executions.at(-1);
  const passesStarted = run.trace.filter((event) => event.type === 'agent_started' && event.actor === agentId).length;
  const hasEvent = (type: TraceEventType) =>
    run.trace.some((event) => event.type === type && event.data['agentId'] === agentId);

  if (hasEvent('report_kept')) return { label: 'First report kept', tone: 'warn' };
  const passesReported = last?.status === 'succeeded' ? last.pass : 0;
  if (run.status === 'running' && passesStarted > passesReported && !hasEvent('agent_unavailable')) {
    return { label: 'Working', tone: 'info', working: true };
  }
  if (!last) return { label: run.status === 'running' ? 'Waiting' : 'Not run', tone: 'neutral' };
  return last.status === 'failed' ? { label: 'No report', tone: 'bad' } : { label: 'Reported', tone: 'good' };
}
