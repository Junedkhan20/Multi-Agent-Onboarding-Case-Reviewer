import type { DecisionOutcome, ExecutedAction } from '@onboarding/shared';

/**
 * The boundary between "decided" and "done".
 * Agents and the supervisor have no route here: an action is only derived from a stored
 * decision, in the same transaction, and the schema allows one action per decision.
 * This demo simulates every action. A production version would write to an outbox instead.
 */
export function actionFor(outcome: DecisionOutcome): Pick<ExecutedAction, 'type' | 'detail'> {
  switch (outcome) {
    case 'approve':
      return { type: 'OPEN_ACCOUNT', detail: 'Simulated: account opening requested.' };
    case 'reject':
      return { type: 'SEND_DECLINE_NOTICE', detail: 'Simulated: decline notice queued.' };
    case 'request_information':
      return { type: 'REQUEST_INFORMATION', detail: 'Simulated: applicant asked for more information.' };
  }
}
