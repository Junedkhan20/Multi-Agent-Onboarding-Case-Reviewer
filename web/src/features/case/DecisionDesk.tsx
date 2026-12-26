import type { DecisionOutcome, RunDetail } from '@onboarding/shared';
import { App, Form } from 'antd';
import { useState } from 'react';
import { api, type FieldErrors, messageOf, RequestError } from '../../api';
import { ActionButton, Notice, Sheet } from '../../components';
import { FormErrors, TextAreaField, TextField } from '../../components/form/fields';
import { DECISION } from '../../lib/format';

interface Props {
  run: RunDetail;
  onDecided: (run: RunDetail) => Promise<void>;
}

export function DecisionDesk({ run, onDecided }: Props) {
  const { message } = App.useApp();
  const [reviewer, setReviewer] = useState('');
  const [comment, setComment] = useState('');
  const [pending, setPending] = useState<DecisionOutcome | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<FieldErrors>({});
  const sanctioned = run.findings.some((finding) => finding.id === 'RISK.SANCTIONS_CONFIRMED');

  const decide = async (outcome: DecisionOutcome) => {
    setError(null);
    setFields({});
    if (reviewer.trim().length < 2) {
      setFields({ reviewer: 'Enter your name' });
      return;
    }
    setPending(outcome);
    try {
      const decided = await api.decide(run.id, { outcome, reviewer, comment });
      message.success(DECISION[outcome].label);
      await onDecided(decided);
    } catch (failure) {
      if (failure instanceof RequestError) setFields(failure.fields);
      setError(messageOf(failure));
      setPending(null);
    }
  };
  const button = (outcome: DecisionOutcome) => ({
    busy: pending === outcome,
    disabled: pending !== null && pending !== outcome,
    onClick: () => void decide(outcome),
  });

  return (
    <Sheet title="Your decision" className="border-t-4 border-t-rose">
      <p className="mb-4 text-ink-soft">
        Nothing is executed until you decide. Add a comment unless you approve in line with the recommendation.
      </p>
      <FormErrors value={fields}>
        <Form layout="vertical">
          <TextField label="Your name" path="reviewer" value={reviewer} onChange={(value) => setReviewer(value ?? '')} />
          <TextAreaField label="Comment" path="comment" maxLength={2000} value={comment} onChange={(value) => setComment(value ?? '')} />
          {error && <Notice>{error}</Notice>}
          <div className="grid gap-2">
            {/* Filled only when the AI recommends approval, so the page never nudges against its own advice. */}
            <ActionButton type={run.recommendation?.outcome === 'approve' ? 'primary' : 'default'} {...button('approve')} disabled={sanctioned || button('approve').disabled}>
              Approve
            </ActionButton>
            <ActionButton {...button('request_information')}>Request information</ActionButton>
            <ActionButton danger {...button('reject')}>
              Reject
            </ActionButton>
          </div>
          {sanctioned && <p className="mt-3 text-stop">Approval is blocked: there is a confirmed sanctions match.</p>}
        </Form>
      </FormErrors>
    </Sheet>
  );
}
