import type { AgentDescriptor, AppConfig, AutonomyMetrics, CaseSummary } from '@onboarding/shared';
import { CaseStatusTag, Guilloche, Rosette, Sheet } from '../../components';
import { percent } from '../../lib/format';
import { paths } from '../../lib/routes';

interface Props {
  config: AppConfig;
  metrics: AutonomyMetrics | null;
  cases: CaseSummary[];
}

export default function HomePage({ config, metrics, cases }: Props) {
  const waiting = cases.filter((item) => item.status === 'awaiting_human');
  return (
    <div className="space-y-5">
      <section className="relative overflow-hidden rounded-lg border border-rule bg-sheet px-6 py-9 sm:px-10">
        <Guilloche />
        <Rosette seed="ONB" className="absolute -right-16 -bottom-24 size-96 text-rose/50 max-md:hidden" />
        <div className="relative max-w-xl">
          <h1 className="engraved text-3xl leading-tight sm:text-4xl">Four agents advise. You hold the stamp.</h1>
          <p className="mt-3 text-base">
            A supervisor coordinates the agents and policy rules check their result. A person decides every case, unless
            it is a clean approval and you allow automatic processing.
          </p>
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <Sheet title="Waiting for your decision">
          {waiting.length === 0 ? (
            <p className="text-ink-soft">Nothing is waiting. Select a case from the list to review it.</p>
          ) : (
            <ul className="divide-y divide-rule">
              {waiting.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <a href={paths.case(item.id)} className="font-semibold text-sea underline">
                    {item.applicantName}
                  </a>
                  <span className="grow text-ink-soft">{item.title}</span>
                  <CaseStatusTag status={item.status} />
                </li>
              ))}
            </ul>
          )}
        </Sheet>
        {metrics && <AutonomyEvidence metrics={metrics} />}
      </div>

      <Sheet title="The agents">
        <div className="grid gap-x-8 gap-y-6 md:grid-cols-2">
          {config.agents.map((agent) => (
            <AgentProfile key={agent.id} agent={agent} />
          ))}
        </div>
      </Sheet>
    </div>
  );
}

function AutonomyEvidence({ metrics }: { metrics: AutonomyMetrics }) {
  const figures = [
    ['Human decisions', metrics.humanDecisions],
    ['Agreed with the AI', metrics.agreementRate === null ? 'No data' : percent(metrics.agreementRate)],
    ['Automatic approvals', metrics.automaticApprovals],
    ['Clean approvals a person refused', metrics.unsafeAutoApprovals],
  ] as const;
  return (
    <Sheet title="Evidence for more autonomy">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-4">
        {figures.map(([label, value]) => (
          <div key={label} className="flex flex-col-reverse justify-end">
            <dt className="text-ink-soft">{label}</dt>
            <dd className="engraved text-2xl">{value}</dd>
          </div>
        ))}
      </dl>
    </Sheet>
  );
}

const AgentProfile = ({ agent }: { agent: AgentDescriptor }) => (
  <article className="flex gap-4">
    <Rosette seed={agent.id} className="size-16 shrink-0 text-sea" />
    <div>
      <h3 className="font-semibold">{agent.name}</h3>
      <p>{agent.goal}</p>
      <p className="mt-1.5 text-ink-soft">
        <strong className="text-ink">Receives:</strong> {agent.receives}
      </p>
      <p className="text-ink-soft">
        <strong className="text-ink">Produces:</strong> {agent.produces}
      </p>
    </div>
  </article>
);
