import { UploadOutlined } from '@ant-design/icons';
import type { OnboardingCaseData } from '@onboarding/shared';
import { App, Button, Form, Skeleton, Upload } from 'antd';
import { useEffect, useState } from 'react';
import { api, type FieldErrors, messageOf, RequestError } from '../../api';
import { ActionButton, Guilloche, Notice } from '../../components';
import { FormErrors, keepEnterInPickers } from '../../components/form/fields';
import { goTo, paths } from '../../lib/routes';
import { blankCase, readCaseFile, validateCase } from './caseDraft';
import { DocumentsSection } from './DocumentsSection';
import { OccupationSection } from './OccupationSection';
import { AddressSection, ApplicationSection, CustomerSection, IdentitySection, RiskSection } from './sections';

interface Props {
  caseId?: string;
  onSaved: () => Promise<void>;
}

export default function CaseEditorPage({ caseId, onSaved }: Props) {
  const { message } = App.useApp();
  const [draft, setDraft] = useState<OnboardingCaseData | null>(caseId ? null : blankCase);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!caseId) return;
    let cancelled = false;
    api.case(caseId).then(
      (detail) => !cancelled && setDraft(detail.data),
      (failure: unknown) => !cancelled && setProblem(messageOf(failure)),
    );
    return () => {
      cancelled = true;
    };
  }, [caseId]);

  const showProblem = (text: string, fields: FieldErrors = {}) => {
    setErrors(fields);
    setProblem(text);
    window.scrollTo({ top: 0 });
  };

  const fillFrom = async (file: File) => {
    try {
      setDraft(await readCaseFile(file));
      setErrors({});
      setProblem(null);
      message.success('Form filled from the file. Check it, then save.');
    } catch (failure) {
      showProblem(messageOf(failure));
    }
  };

  const save = async () => {
    const result = validateCase(draft);
    if (!result.ok) {
      showProblem('Some values are missing or not valid. They are marked below.', result.errors);
      return;
    }
    setErrors({});
    setProblem(null);
    setSaving(true);
    try {
      const saved = caseId ? await api.updateCase(caseId, result.data) : await api.createCase(result.data);
      await onSaved();
      message.success('Case saved');
      goTo(paths.case(saved.id));
    } catch (failure) {
      showProblem(messageOf(failure), failure instanceof RequestError ? failure.fields : {});
      setSaving(false);
    }
  };

  if (!draft) return problem ? <Notice>{problem}</Notice> : <Skeleton active />;

  const change = (part: Partial<OnboardingCaseData>) => setDraft({ ...draft, ...part });
  const section = { draft, onChange: change };

  return (
    <>
      <section className="relative mb-5 overflow-hidden rounded-lg border border-rule bg-sheet px-6 py-6">
        <Guilloche />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-xl">
            <h1 className="engraved text-3xl">{caseId ? 'Edit case' : 'New case'}</h1>
            <p className="mt-1">
              Use invented people and companies only. You may leave gaps: finding them is part of the review.
            </p>
          </div>
          <div>
            <Upload
              accept=".json,application/json"
              showUploadList={false}
              beforeUpload={(file) => {
                void fillFrom(file);
                return Upload.LIST_IGNORE; // the file is read here and never sent anywhere
              }}
            >
              <Button icon={<UploadOutlined />}>Fill from a JSON file</Button>
            </Upload>
            <p className="mt-1 text-[13px] text-ink-soft">Examples are in the data/samples folder.</p>
          </div>
        </div>
      </section>
      {problem && <Notice>{problem}</Notice>}

      <FormErrors value={errors}>
        <Form layout="vertical" disabled={saving} onKeyDown={keepEnterInPickers} onFinish={() => void save()}>
          <ApplicationSection {...section} />
          <CustomerSection {...section} />
          <IdentitySection {...section} />
          <AddressSection {...section} />
          <OccupationSection occupation={draft.occupation} onChange={(occupation) => change({ occupation })} />
          <DocumentsSection documents={draft.documents} onChange={(documents) => change({ documents })} />
          <RiskSection {...section} />
          <div className="sticky bottom-0 -mx-1 flex gap-3 border-t border-rule bg-page/95 px-1 py-3">
            <ActionButton type="primary" htmlType="submit" busy={saving}>
              Save case
            </ActionButton>
            <Button href={caseId ? paths.case(caseId) : paths.home}>Cancel</Button>
          </div>
        </Form>
      </FormErrors>
    </>
  );
}
