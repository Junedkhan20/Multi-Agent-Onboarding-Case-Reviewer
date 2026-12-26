import type { CaseDetail } from '@onboarding/shared';
import { CaseStatusTag, DataList, Guilloche, MrzStrip, Rosette } from '../../components';
import { countryName, humanise } from '../../lib/format';

/** The case header, laid out like the data page of a passport. */
export function DataPage({ detail }: { detail: CaseDetail }) {
  const { customer, identity, submittedOn } = detail.data;
  return (
    <section className="relative overflow-hidden rounded-lg border border-rule bg-sheet">
      <Guilloche />
      <div className="relative flex gap-6 px-5 py-5 sm:px-7">
        <Rosette seed={detail.reference} className="size-40 shrink-0 text-rose max-sm:hidden" />
        <div className="min-w-0 grow">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="engraved text-3xl leading-tight break-words">{detail.applicantName}</h1>
              <p className="text-ink-soft">
                <span className="font-mono text-sm">{detail.reference}</span>, {detail.title}
              </p>
            </div>
            <CaseStatusTag status={detail.status} />
          </div>
          <DataList
            layout="stacked"
            className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 md:grid-cols-4"
            items={[
              { label: 'Date of birth', value: customer.dateOfBirth },
              { label: 'Nationality', value: countryName(customer.nationality) ?? customer.nationality },
              { label: humanise(identity.documentType), value: identity.documentNumber },
              { label: 'Submitted', value: submittedOn },
            ]}
          />
        </div>
      </div>
      <div className="relative">
        <MrzStrip
          lines={[
            [`C<${customer.nationality}`, ...customer.fullName.split(' ').reverse()],
            [detail.reference, customer.dateOfBirth, identity.documentNumber ?? ''],
          ]}
        />
      </div>
    </section>
  );
}
