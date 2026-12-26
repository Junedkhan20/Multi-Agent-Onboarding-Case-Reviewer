import { IdentityDocumentType, type OnboardingCaseData } from '@onboarding/shared';
import { CountryField, DateField, NumberField, SelectField, TagsField, TextAreaField, TextField } from '../../components/form/fields';
import { FieldGrid, FormSection } from '../../components/form/FormSection';

interface SectionProps {
  draft: OnboardingCaseData;
  onChange: (part: Partial<OnboardingCaseData>) => void;
}

export const ApplicationSection = ({ draft, onChange }: SectionProps) => (
  <FormSection title="Application">
    <FieldGrid>
      <TextField label="Title" path="title" value={draft.title} onChange={(title) => onChange({ title: title ?? '' })} />
      <DateField label="Submitted on" path="submittedOn" value={draft.submittedOn} onChange={(date) => onChange({ submittedOn: date ?? '' })} />
    </FieldGrid>
  </FormSection>
);

export function CustomerSection({ draft: { customer }, onChange }: SectionProps) {
  const set = (part: Partial<typeof customer>) => onChange({ customer: { ...customer, ...part } });
  return (
    <FormSection title="Customer profile">
      <FieldGrid>
        <TextField label="Full name" path="customer.fullName" value={customer.fullName} onChange={(value) => set({ fullName: value ?? '' })} />
        <TagsField label="Previous names" path="customer.previousNames" hint="Press Enter after each name" value={customer.previousNames} onChange={(previousNames) => set({ previousNames })} />
        <DateField label="Date of birth" path="customer.dateOfBirth" value={customer.dateOfBirth} onChange={(value) => set({ dateOfBirth: value ?? '' })} />
        <CountryField label="Nationality" path="customer.nationality" value={customer.nationality} onChange={(value) => set({ nationality: value ?? '' })} />
        <CountryField label="Country of residence" path="customer.countryOfResidence" value={customer.countryOfResidence} onChange={(value) => set({ countryOfResidence: value ?? '' })} />
        <TextField label="Email" path="customer.email" type="email" value={customer.email} onChange={(email) => set({ email })} />
        <TextField label="Phone" path="customer.phone" value={customer.phone} onChange={(phone) => set({ phone })} />
      </FieldGrid>
    </FormSection>
  );
}

export function IdentitySection({ draft: { identity }, onChange }: SectionProps) {
  const set = (part: Partial<typeof identity>) => onChange({ identity: { ...identity, ...part } });
  return (
    <FormSection title="Identity details">
      <FieldGrid>
        <SelectField label="Document type" path="identity.documentType" value={identity.documentType} options={IdentityDocumentType.options} onChange={(documentType) => set({ documentType })} />
        <TextField label="Document number" path="identity.documentNumber" value={identity.documentNumber} onChange={(documentNumber) => set({ documentNumber })} />
        <TextField label="Name on document" path="identity.nameOnDocument" value={identity.nameOnDocument} onChange={(nameOnDocument) => set({ nameOnDocument })} />
        <DateField label="Date of birth on document" path="identity.dateOfBirthOnDocument" value={identity.dateOfBirthOnDocument} onChange={(dateOfBirthOnDocument) => set({ dateOfBirthOnDocument })} />
        <CountryField label="Issuing country" path="identity.issuingCountry" value={identity.issuingCountry} onChange={(issuingCountry) => set({ issuingCountry })} />
        <DateField label="Expiry date" path="identity.expiryDate" value={identity.expiryDate} onChange={(expiryDate) => set({ expiryDate })} />
      </FieldGrid>
    </FormSection>
  );
}

export function AddressSection({ draft: { address }, onChange }: SectionProps) {
  const set = (part: Partial<typeof address>) => onChange({ address: { ...address, ...part } });
  return (
    <FormSection title="Address">
      <FieldGrid>
        <TextField label="Address line 1" path="address.line1" value={address.line1} onChange={(line1) => set({ line1 })} />
        <TextField label="City" path="address.city" value={address.city} onChange={(city) => set({ city })} />
        <TextField label="Postcode" path="address.postcode" value={address.postcode} onChange={(postcode) => set({ postcode })} />
        <CountryField label="Country" path="address.country" value={address.country} onChange={(value) => set({ country: value ?? '' })} />
      </FieldGrid>
    </FormSection>
  );
}

export function RiskSection({ draft, onChange }: SectionProps) {
  const risk = draft.riskIndicators;
  const set = (part: Partial<typeof risk>) => onChange({ riskIndicators: { ...risk, ...part } });
  return (
    <FormSection title="Risk indicators">
      <FieldGrid>
        <SelectField label="Sanctions screening" path="riskIndicators.sanctionsScreening" value={risk.sanctionsScreening} options={['not_screened', 'clear', 'potential_match', 'confirmed_match']} onChange={(sanctionsScreening) => set({ sanctionsScreening })} />
        <SelectField label="Politically exposed" path="riskIndicators.politicallyExposed" value={risk.politicallyExposed ? 'yes' : 'no'} options={['no', 'yes']} onChange={(value) => set({ politicallyExposed: value === 'yes' })} />
        <SelectField label="Adverse media" path="riskIndicators.adverseMedia" value={risk.adverseMedia} options={['none', 'unconfirmed', 'confirmed']} onChange={(adverseMedia) => set({ adverseMedia })} />
        <SelectField label="Cash usage" path="riskIndicators.cashIntensity" value={risk.cashIntensity} options={['low', 'medium', 'high']} onChange={(cashIntensity) => set({ cashIntensity })} />
        <TextField label="Source of funds" path="riskIndicators.sourceOfFunds" value={risk.sourceOfFunds} onChange={(sourceOfFunds) => set({ sourceOfFunds })} />
        <NumberField label="Expected monthly turnover" path="riskIndicators.expectedMonthlyTurnover" value={risk.expectedMonthlyTurnover} onChange={(expectedMonthlyTurnover) => set({ expectedMonthlyTurnover })} />
        <TagsField label="Transaction countries" path="riskIndicators.transactionCountries" upperCase hint="Two-letter codes, such as GB" value={risk.transactionCountries} onChange={(transactionCountries) => set({ transactionCountries })} />
        <TextAreaField label="Applicant notes" path="applicantNotes" maxLength={2000} value={draft.applicantNotes} onChange={(applicantNotes) => onChange({ applicantNotes })} />
      </FieldGrid>
    </FormSection>
  );
}
