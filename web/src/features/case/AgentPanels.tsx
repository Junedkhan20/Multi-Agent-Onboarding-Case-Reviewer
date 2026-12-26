import type { AgentDescriptor, RunDetail } from '@onboarding/shared';
import { Button, Drawer } from 'antd';
import { useState } from 'react';
import { SeverityTag, Sheet, Tag } from '../../components';
import { percent } from '../../lib/format';
import { type AgentView, viewAgent } from './agentState';

export function AgentPanels({ run, agents }: { run: RunDetail; agents: AgentDescriptor[] }) {
  const [openId, setOpenId] = useState<AgentDescriptor['id'] | null>(null);
  const open = agents.find((agent) => agent.id === openId);
  return (
    <div className="grid items-start gap-5 @3xl:grid-cols-2">
      {agents.map((agent) => (
        <AgentPanel key={agent.id} agent={agent} view={viewAgent(run, agent.id)} onInspect={() => setOpenId(agent.id)} />
      ))}
      <Drawer open={open !== undefined} onClose={() => setOpenId(null)} size={680} title={open?.name}>
        {open && <Executions view={viewAgent(run, open.id)} />}
      </Drawer>
    </div>
  );
}

interface PanelProps {
  agent: AgentDescriptor;
  view: AgentView;
  onInspect: () => void;
}

function AgentPanel({ agent, view, onInspect }: PanelProps) {
  const { state, output, findings, executions } = view;
  return (
    <Sheet title={agent.name} extra={<Tag tone={state.tone}>{state.label}</Tag>}>
      <p className="text-ink-soft">{agent.goal}</p>
      {output?.summary && (
        <p className="mt-2">
          {output.summary}
          {output.confidence !== undefined && <span className="text-ink-soft"> Confidence {percent(output.confidence)}.</span>}
        </p>
      )}
      {findings.length > 0 && (
        <ul className="mt-3 divide-y divide-rule/70 border-y border-rule/70">
          {findings.map((finding) => (
            <li key={finding.id} className="grid grid-cols-[4.75rem_minmax(0,1fr)] gap-3 py-2.5">
              <span>
                <SeverityTag severity={finding.severity} />
              </span>
              <div>
                <p className="font-semibold">{finding.title}</p>
                <p className="break-words text-ink-soft">{finding.detail}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
      {output && findings.length === 0 && agent.id !== 'recommendation' && <p className="mt-2">No issues found.</p>}
      {executions.length > 0 && (
        <Button type="link" className="mt-2 px-0" onClick={onInspect}>
          Typed input and output ({executions.length} {executions.length === 1 ? 'execution' : 'executions'})
        </Button>
      )}
    </Sheet>
  );
}

const Executions = ({ view }: { view: AgentView }) => (
  <div className="space-y-6">
    {view.executions.map((execution) => (
      <article key={execution.id}>
        <h3 className="font-semibold">
          Pass {execution.pass}, attempt {execution.attempt}: {execution.status}
        </h3>
        <p className="text-ink-soft">
          {execution.durationMs} ms
          {execution.inputTokens !== null && `, ${execution.inputTokens} tokens in, ${execution.outputTokens} out`}
        </p>
        {execution.error && <p className="text-stop">{execution.error}</p>}
        <Json label="Input" value={execution.input} />
        <Json label="Output" value={execution.output} />
      </article>
    ))}
  </div>
);

const Json = ({ label, value }: { label: string; value: unknown }) => (
  <>
    <p className="mt-2 text-ink-soft">{label}</p>
    <pre tabIndex={0} aria-label={label} className="max-h-80 overflow-auto rounded-md bg-page p-3 font-mono text-xs leading-5">
      {JSON.stringify(value, null, 2)}
    </pre>
  </>
);
