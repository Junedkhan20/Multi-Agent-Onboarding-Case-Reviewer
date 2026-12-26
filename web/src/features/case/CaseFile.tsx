import type { OnboardingCaseData, SupportingDocument } from '@onboarding/shared';
import { Button, Table } from 'antd';
import { DataList, Sheet } from '../../components';
import { display, fieldLabel, humanise } from '../../lib/format';

const toItems = (section: object) =>
  Object.entries(section).map(([key, value]) => ({ label: fieldLabel(key), value: value as unknown }));

/** Everything the applicant submitted, exactly as the agents receive it. */
export function CaseFile({ data, editHref }: { data: OnboardingCaseData; editHref: string | null }) {
  const sections: [string, object][] = [
    ['Customer profile', data.customer],
    ['Identity details', data.identity],
    ['Address', data.address],
    [data.occupation.kind === 'company' ? 'Company' : 'Employment', data.occupation],
    ['Risk indicators', data.riskIndicators],
  ];
  return (
    <Sheet title="Case data" extra={editHref && <Button href={editHref}>Edit case</Button>}>
      <div className="grid gap-x-10 gap-y-6 @2xl:grid-cols-2">
        {sections.map(([title, section]) => (
          <div key={title}>
            <h3 className="mb-1 font-semibold">{title}</h3>
            <DataList items={toItems(section)} />
          </div>
        ))}
        {data.applicantNotes && (
          <div>
            <h3 className="mb-1 font-semibold">Applicant notes (untrusted)</h3>
            <blockquote className="rounded-md bg-hold-wash px-4 py-3 break-words">{data.applicantNotes}</blockquote>
          </div>
        )}
      </div>
      <h3 className="mt-6 mb-2 font-semibold">Supporting documents</h3>
      <Table<SupportingDocument & { key: number }>
        size="small"
        pagination={false}
        scroll={{ x: 640 }}
        locale={{ emptyText: 'No documents on file.' }}
        dataSource={data.documents.map((document, key) => ({ ...document, key }))}
        columns={[
          { title: 'Document', dataIndex: 'type', render: humanise },
          { title: 'Status', dataIndex: 'status', render: humanise },
          { title: 'Name shown', dataIndex: 'nameOnDocument', render: display },
          { title: 'Address shown', dataIndex: 'addressOnDocument', render: display },
          { title: 'Issued', dataIndex: 'issuedOn', className: 'whitespace-nowrap', render: display },
        ]}
      />
    </Sheet>
  );
}
