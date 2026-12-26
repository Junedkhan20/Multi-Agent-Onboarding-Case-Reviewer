import type { AgentDescriptor } from '@onboarding/shared';
import { completenessAgent } from './completeness';
import { identityAgent } from './identity';
import { recommendationAgent } from './recommendation';
import { riskAgent } from './risk';

export { completenessAgent, identityAgent, recommendationAgent, riskAgent };

export const AGENT_DESCRIPTORS: AgentDescriptor[] = [
  completenessAgent.descriptor,
  identityAgent.descriptor,
  riskAgent.descriptor,
  recommendationAgent.descriptor,
];
