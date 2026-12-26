import type { RunStatus, WorkflowStage } from '@onboarding/shared';

/** The only legal moves. Anything else is a bug and stops the run. */
const TRANSITIONS: Record<WorkflowStage, readonly WorkflowStage[]> = {
  intake: ['specialist_review', 'failed'],
  specialist_review: ['risk_assessment', 'failed'],
  risk_assessment: ['recommendation', 'failed'],
  recommendation: ['clarification', 'policy_check', 'failed'],
  clarification: ['risk_assessment', 'recommendation', 'failed'],
  policy_check: ['autonomy_gate', 'failed'],
  autonomy_gate: ['awaiting_human', 'completed', 'failed'],
  awaiting_human: ['completed'],
  completed: [],
  failed: [],
};

export const canMove = (from: WorkflowStage, to: WorkflowStage): boolean => TRANSITIONS[from].includes(to);

export function assertMove(from: WorkflowStage, to: WorkflowStage): void {
  if (!canMove(from, to)) throw new Error(`Illegal workflow transition: ${from} -> ${to}`);
}

export function statusFor(stage: WorkflowStage): RunStatus {
  switch (stage) {
    case 'awaiting_human':
    case 'completed':
    case 'failed':
      return stage;
    default:
      return 'running';
  }
}
