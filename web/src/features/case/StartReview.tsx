import type { AppConfig, AutonomyMode, FaultInjection } from '@onboarding/shared';
import { Checkbox, Radio, Select } from 'antd';
import { useState } from 'react';
import { messageOf } from '../../api';
import { ActionButton, Notice, Sheet } from '../../components';

const MODES: { value: AutonomyMode; title: string; detail: string }[] = [
  { value: 'human_approval', title: 'Human approval required', detail: 'A person decides every case.' },
  {
    value: 'human_on_exception',
    title: 'Human review only on exception',
    detail: 'Clean approvals finish automatically. Everything else goes to a person.',
  },
];

interface Props {
  config: AppConfig;
  disabled: boolean;
  hasRun: boolean;
  onStart: (mode: AutonomyMode, fault: FaultInjection | null) => Promise<void>;
}

export function StartReview({ config, disabled, hasRun, onStart }: Props) {
  const [mode, setMode] = useState<AutonomyMode>('human_approval');
  const [faulty, setFaulty] = useState(false);
  const [fault, setFault] = useState<FaultInjection>({ agentId: 'risk_indicator', kind: 'error', persistence: 'once' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      await onStart(mode, faulty ? fault : null);
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet title={hasRun ? 'Review again' : 'Start a review'}>
      <Radio.Group
        aria-label="Autonomy mode"
        className="grid gap-2"
        value={mode}
        disabled={disabled || busy}
        onChange={(event) => setMode(event.target.value as AutonomyMode)}
      >
        {MODES.map((option) => (
          <Radio
            key={option.value}
            value={option.value}
            className="m-0 items-start rounded-md border border-rule p-3 has-checked:border-rose has-checked:bg-rose/8"
          >
            <span className="block font-semibold">{option.title}</span>
            <span className="block text-ink-soft">{option.detail}</span>
          </Radio>
        ))}
      </Radio.Group>

      {config.faultInjection && (
        <div className="mt-4">
          <Checkbox checked={faulty} disabled={disabled || busy} onChange={(event) => setFaulty(event.target.checked)}>
            Simulate an agent failure (demo)
          </Checkbox>
          {faulty && (
            <div className="mt-2 grid gap-2">
              <Select
                aria-label="Agent that fails"
                value={fault.agentId}
                onChange={(agentId) => setFault({ ...fault, agentId })}
                options={config.agents.map((agent) => ({ value: agent.id, label: agent.name }))}
              />
              <Select
                aria-label="Kind of failure"
                value={fault.kind}
                onChange={(kind) => setFault({ ...fault, kind })}
                options={[
                  { value: 'error', label: 'Provider error' },
                  { value: 'timeout', label: 'Timeout' },
                  { value: 'incomplete_output', label: 'Incomplete output' },
                ]}
              />
              <Select
                aria-label="How often it fails"
                value={fault.persistence}
                onChange={(persistence) => setFault({ ...fault, persistence })}
                options={[
                  { value: 'once', label: 'Once, then recovers' },
                  { value: 'always', label: 'Every attempt' },
                ]}
              />
            </div>
          )}
        </div>
      )}
      <div className="mt-4">
        {error && <Notice>{error}</Notice>}
        {/* Only one button per screen is filled: once a review exists, that is the decision. */}
        <ActionButton type={hasRun ? 'default' : 'primary'} block disabled={disabled} busy={busy} onClick={() => void start()}>
          {disabled ? 'Review in progress' : 'Run the agents'}
        </ActionButton>
      </div>
    </Sheet>
  );
}
