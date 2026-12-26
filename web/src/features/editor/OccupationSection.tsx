import type { Occupation } from '@onboarding/shared';
import { Button } from 'antd';
import { CountryField, NumberField, SelectField, TextField } from '../../components/form/fields';
import { FieldGrid, FormSection, RepeatedItem } from '../../components/form/FormSection';
import { blankOccupation } from './caseDraft';

const MAX_OWNERS = 20;

interface Props {
  occupation: Occupation;
  onChange: (next: Occupation) => void;
}

export function OccupationSection({ occupation, onChange }: Props) {
  return (
    <FormSection title="Employment or company">
      <FieldGrid>
        <SelectField label="Applicant type" path="occupation.kind" value={occupation.kind} options={['employed', 'company', 'not_working']} onChange={(kind) => onChange(blankOccupation(kind))} />
        <NumberField label="Yearly income" path="occupation.annualIncome" value={occupation.annualIncome} onChange={(annualIncome) => onChange({ ...occupation, annualIncome })} />
        {occupation.kind === 'employed' && (
          <>
            <TextField label="Employer" path="occupation.employerName" value={occupation.employerName} onChange={(employerName) => onChange({ ...occupation, employerName })} />
            <TextField label="Job title" path="occupation.jobTitle" value={occupation.jobTitle} onChange={(jobTitle) => onChange({ ...occupation, jobTitle })} />
          </>
        )}
        {occupation.kind === 'not_working' && (
          <SelectField label="Status" path="occupation.status" value={occupation.status} options={['student', 'retired', 'unemployed']} onChange={(status) => onChange({ ...occupation, status })} />
        )}
        {occupation.kind === 'company' && (
          <>
            <TextField label="Company name" path="occupation.companyName" value={occupation.companyName} onChange={(companyName) => onChange({ ...occupation, companyName })} />
            <TextField label="Registration number" path="occupation.registrationNumber" value={occupation.registrationNumber} onChange={(registrationNumber) => onChange({ ...occupation, registrationNumber })} />
            <CountryField label="Country of incorporation" path="occupation.countryOfIncorporation" value={occupation.countryOfIncorporation} onChange={(value) => onChange({ ...occupation, countryOfIncorporation: value ?? '' })} />
            <TextField label="Industry" path="occupation.industry" value={occupation.industry} onChange={(industry) => onChange({ ...occupation, industry })} />
          </>
        )}
      </FieldGrid>
      {occupation.kind === 'company' && <BeneficialOwners company={occupation} onChange={onChange} />}
    </FormSection>
  );
}

type Company = Extract<Occupation, { kind: 'company' }>;

function BeneficialOwners({ company, onChange }: { company: Company; onChange: (next: Company) => void }) {
  const owners = company.beneficialOwners;
  const setOwners = (beneficialOwners: Company['beneficialOwners']) => onChange({ ...company, beneficialOwners });
  return (
    <>
      <h3 className="mb-2 font-semibold">Beneficial owners</h3>
      {owners.map((owner, index) => {
        const path = `occupation.beneficialOwners.${index}`;
        const set = (part: Partial<typeof owner>) =>
          setOwners(owners.map((item, position) => (position === index ? { ...item, ...part } : item)));
        return (
          <RepeatedItem key={index} noun="owner" index={index} onRemove={() => setOwners(owners.filter((_, position) => position !== index))}>
            <TextField label="Name" path={`${path}.name`} value={owner.name} onChange={(value) => set({ name: value ?? '' })} />
            <NumberField label="Ownership %" path={`${path}.ownershipPercent`} max={100} value={owner.ownershipPercent} onChange={(value) => set({ ownershipPercent: value ?? 0 })} />
          </RepeatedItem>
        );
      })}
      <Button className="mb-3" disabled={owners.length >= MAX_OWNERS} onClick={() => setOwners([...owners, { name: '', ownershipPercent: 0 }])}>
        Add owner
      </Button>
    </>
  );
}
