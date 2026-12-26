import {
  DocumentType,
  IdentityDocumentType,
  type Occupation,
  OnboardingCaseData,
  type SupportingDocument,
} from '@onboarding/shared';
import { type ChangeEvent, createContext, type FormEvent, type ReactNode, useContext, useEffect, useState } from 'react';
import { api, type FieldErrors, messageOf, RequestError } from './api';
import { Alert, goTo, humanise } from './ui';

const today = () => new Date().toISOString().slice(0, 10);

const blankCase = (): OnboardingCaseData => ({
  synthetic: true,
  title: '',
  submittedOn: today(),
  customer: { fullName: '', previousNames: [], dateOfBirth: '', nationality: 'GB', countryOfResidence: 'GB', email: null, phone: null },
  identity: { documentType: 'passport', documentNumber: null, nameOnDocument: null, dateOfBirthOnDocument: null, issuingCountry: 'GB', expiryDate: null },
  address: { line1: null, city: null, postcode: null, country: 'GB' },
  occupation: blankOccupation('employed'),
  documents: [],
  riskIndicators: {
    // A new case has not been screened yet, so it must not look clear.
    sanctionsScreening: 'not_screened',
    politicallyExposed: false,
    adverseMedia: 'none',
    sourceOfFunds: null,
    expectedMonthlyTurnover: null,
    cashIntensity: 'low',
    transactionCountries: ['GB'],
  },
  applicantNotes: null,
});

function blankOccupation(kind: Occupation['kind']): Occupation {
  switch (kind) {
    case 'employed':
      return { kind, employerName: null, jobTitle: null, annualIncome: null };
    case 'company':
      return { kind, companyName: null, registrationNumber: null, countryOfIncorporation: 'GB', industry: null, annualIncome: null, beneficialOwners: [] };
    case 'not_working':
      return { kind, status: 'student', annualIncome: null };
  }
}

const blankDocument = (): SupportingDocument => ({
  type: 'passport',
  fileName: 'document.pdf',
  status: 'verified',
  nameOnDocument: null,
  addressOnDocument: null,
  issuedOn: null,
});

function validate(value: unknown): { data: OnboardingCaseData | null; errors: FieldErrors } {
  const parsed = OnboardingCaseData.safeParse(value);
  if (parsed.success) return { data: parsed.data, errors: {} };
  const errors: FieldErrors = {};
  for (const issue of parsed.error.issues) errors[issue.path.join('.')] ??= issue.message;
  return { data: null, errors };
}

const Errors = createContext<FieldErrors>({});

function Field({ label, path, children, wide }: { label: string; path: string; children: ReactNode; wide?: boolean }) {
  const error = useContext(Errors)[path];
  return (
    <label className={`${wide ? 'wide' : ''} ${error ? 'invalid' : ''}`}>
      {label}
      {children}
      {error && <span className="error-text">{error}</span>}
    </label>
  );
}

interface InputProps {
  label: string;
  path: string;
  value: string | null;
  onChange: (value: string | null) => void;
  type?: 'text' | 'date' | 'email';
  wide?: boolean;
}
/** An empty box becomes null, meaning "not provided". */
const TextField = ({ label, path, value, onChange, type = 'text', wide = false }: InputProps) => (
  <Field label={label} path={path} wide={wide}>
    <input type={type} value={value ?? ''} onChange={(event) => onChange(event.target.value || null)} />
  </Field>
);
const CountryField = ({ label, path, value, onChange }: InputProps) => (
  <Field label={label} path={path}>
    <input value={value ?? ''} maxLength={2} placeholder="GB" onChange={(event) => onChange(event.target.value.toUpperCase() || null)} />
  </Field>
);
const NumberField = ({ label, path, value, onChange }: { label: string; path: string; value: number | null; onChange: (value: number | null) => void }) => (
  <Field label={label} path={path}>
    <input
      type="number"
      min={0}
      step="any"
      value={value ?? ''}
      onChange={(event) => onChange(event.target.value === '' ? null : Number(event.target.value))}
    />
  </Field>
);
function SelectField<T extends string>({ label, path, value, options, onChange }: { label: string; path: string; value: T; options: readonly T[]; onChange: (value: T) => void }) {
  return (
    <Field label={label} path={path}>
      <select value={value} onChange={(event) => onChange(event.target.value as T)}>
        {options.map((option) => (
          <option key={option} value={option}>
            {humanise(option)}
          </option>
        ))}
      </select>
    </Field>
  );
}
/** Keeps the raw text while typing; splits it on commas for the model. */
function ListField({ label, path, value, onChange, upper = false }: { label: string; path: string; value: string[]; onChange: (value: string[]) => void; upper?: boolean }) {
  const [raw, setRaw] = useState(value.join(', '));
  const errors = useContext(Errors);
  const itemError = Object.keys(errors).find((key) => key.startsWith(`${path}.`));
  return (
    <Field label={label} path={itemError ?? path}>
      <input
        value={raw}
        onChange={(event) => {
          const next = upper ? event.target.value.toUpperCase() : event.target.value;
          setRaw(next);
          onChange(next.split(',').map((item) => item.trim()).filter(Boolean));
        }}
      />
    </Field>
  );
}

export function CaseEditor({ caseId, onSaved }: { caseId?: string; onSaved: () => Promise<void> }) {
  const [data, setData] = useState<OnboardingCaseData | null>(caseId ? null : blankCase);
  /** Changes when a file replaces the whole form, so uncontrolled text is rebuilt. */
  const [version, setVersion] = useState(0);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!caseId) return;
    let cancelled = false;
    api.case(caseId).then(
      (detail) => !cancelled && setData(detail.data),
      (failure: unknown) => !cancelled && setMessage(messageOf(failure)),
    );
    return () => {
      cancelled = true;
    };
  }, [caseId]);

  const upload = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    setErrors({});
    try {
      if (file.size > 256 * 1024) throw new Error('The file is larger than 256 KB.');
      let content: unknown;
      try {
        content = JSON.parse(await file.text());
      } catch {
        throw new Error('The file is not valid JSON.');
      }
      const result = validate(content);
      if (!result.data) {
        const problems = Object.entries(result.errors).map(([path, text]) => `${path || 'file'}: ${text}`);
        throw new Error(`The file is not a valid case. ${problems.slice(0, 5).join('; ')}`);
      }
      setData(result.data);
      setVersion((current) => current + 1);
      setMessage(null);
    } catch (failure) {
      setMessage(messageOf(failure));
    } finally {
      input.value = ''; // lets the same file be chosen again after a fix
    }
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const result = validate(data);
    setErrors(result.errors);
    if (!result.data) {
      setMessage('Some values are missing or not valid. They are marked below.');
      window.scrollTo({ top: 0 });
      return;
    }
    setBusy(true);
    try {
      const saved = caseId ? await api.updateCase(caseId, result.data) : await api.createCase(result.data);
      await onSaved();
      goTo(`/cases/${saved.id}`);
    } catch (failure) {
      if (failure instanceof RequestError) setErrors(failure.fields);
      setMessage(messageOf(failure));
      setBusy(false);
      window.scrollTo({ top: 0 });
    }
  };

  if (!data) return message ? <Alert>{message}</Alert> : <p className="muted">Loading the case…</p>;

  const { customer, identity, address, occupation, riskIndicators: risk, documents } = data;
  const patch = (change: Partial<OnboardingCaseData>) => setData({ ...data, ...change });
  const setCustomer = (change: Partial<typeof customer>) => patch({ customer: { ...customer, ...change } });
  const setIdentity = (change: Partial<typeof identity>) => patch({ identity: { ...identity, ...change } });
  const setAddress = (change: Partial<typeof address>) => patch({ address: { ...address, ...change } });
  const setRisk = (change: Partial<typeof risk>) => patch({ riskIndicators: { ...risk, ...change } });
  const setDocument = (index: number, change: Partial<SupportingDocument>) =>
    patch({ documents: documents.map((item, position) => (position === index ? { ...item, ...change } : item)) });

  return (
    <Errors value={errors}>
      <h1>{caseId ? 'Edit case' : 'New case'}</h1>
      <p className="lead">
        Use invented people and companies only. You may leave gaps: finding them is part of the review.
      </p>
      <p>
        <label className="button file">
          Fill from a JSON file
          <input type="file" accept=".json,application/json" onChange={(event) => void upload(event)} />
        </label>{' '}
        <span className="muted">Examples are in the data/samples folder.</span>
      </p>
      {message && <Alert>{message}</Alert>}

      <form key={version} noValidate onSubmit={(event) => void save(event)}>
        <fieldset className="card" disabled={busy}>
          <legend>Application</legend>
          <div className="form-grid">
            <TextField label="Title" path="title" value={data.title} onChange={(value) => patch({ title: value ?? '' })} />
            <TextField label="Submitted on" path="submittedOn" type="date" value={data.submittedOn} onChange={(value) => patch({ submittedOn: value ?? '' })} />
          </div>
        </fieldset>

        <fieldset className="card" disabled={busy}>
          <legend>Customer profile</legend>
          <div className="form-grid">
            <TextField label="Full name" path="customer.fullName" value={customer.fullName} onChange={(value) => setCustomer({ fullName: value ?? '' })} />
            <ListField label="Previous names, separated by commas" path="customer.previousNames" value={customer.previousNames} onChange={(previousNames) => setCustomer({ previousNames })} />
            <TextField label="Date of birth" path="customer.dateOfBirth" type="date" value={customer.dateOfBirth} onChange={(value) => setCustomer({ dateOfBirth: value ?? '' })} />
            <CountryField label="Nationality" path="customer.nationality" value={customer.nationality} onChange={(value) => setCustomer({ nationality: value ?? '' })} />
            <CountryField label="Country of residence" path="customer.countryOfResidence" value={customer.countryOfResidence} onChange={(value) => setCustomer({ countryOfResidence: value ?? '' })} />
            <TextField label="Email" path="customer.email" type="email" value={customer.email} onChange={(email) => setCustomer({ email })} />
            <TextField label="Phone" path="customer.phone" value={customer.phone} onChange={(phone) => setCustomer({ phone })} />
          </div>
        </fieldset>

        <fieldset className="card" disabled={busy}>
          <legend>Identity details</legend>
          <div className="form-grid">
            <SelectField label="Document type" path="identity.documentType" value={identity.documentType} options={IdentityDocumentType.options} onChange={(documentType) => setIdentity({ documentType })} />
            <TextField label="Document number" path="identity.documentNumber" value={identity.documentNumber} onChange={(documentNumber) => setIdentity({ documentNumber })} />
            <TextField label="Name on document" path="identity.nameOnDocument" value={identity.nameOnDocument} onChange={(nameOnDocument) => setIdentity({ nameOnDocument })} />
            <TextField label="Date of birth on document" path="identity.dateOfBirthOnDocument" type="date" value={identity.dateOfBirthOnDocument} onChange={(dateOfBirthOnDocument) => setIdentity({ dateOfBirthOnDocument })} />
            <CountryField label="Issuing country" path="identity.issuingCountry" value={identity.issuingCountry} onChange={(issuingCountry) => setIdentity({ issuingCountry })} />
            <TextField label="Expiry date" path="identity.expiryDate" type="date" value={identity.expiryDate} onChange={(expiryDate) => setIdentity({ expiryDate })} />
          </div>
        </fieldset>

        <fieldset className="card" disabled={busy}>
          <legend>Address</legend>
          <div className="form-grid">
            <TextField label="Address line 1" path="address.line1" value={address.line1} onChange={(line1) => setAddress({ line1 })} />
            <TextField label="City" path="address.city" value={address.city} onChange={(city) => setAddress({ city })} />
            <TextField label="Postcode" path="address.postcode" value={address.postcode} onChange={(postcode) => setAddress({ postcode })} />
            <CountryField label="Country" path="address.country" value={address.country} onChange={(value) => setAddress({ country: value ?? '' })} />
          </div>
        </fieldset>

        <fieldset className="card" disabled={busy}>
          <legend>Employment or company</legend>
          <OccupationFields occupation={occupation} onChange={(next) => patch({ occupation: next })} />
        </fieldset>

        <fieldset className="card" disabled={busy}>
          <legend>Supporting documents</legend>
          {documents.map((document, index) => (
            <div key={index} className="repeat">
              <div className="form-grid">
                <SelectField label="Type" path={`documents.${index}.type`} value={document.type} options={DocumentType.options} onChange={(type) => setDocument(index, { type })} />
                <SelectField label="Status" path={`documents.${index}.status`} value={document.status} options={['verified', 'unverified', 'illegible']} onChange={(status) => setDocument(index, { status })} />
                <TextField label="File name" path={`documents.${index}.fileName`} value={document.fileName} onChange={(value) => setDocument(index, { fileName: value ?? '' })} />
                <TextField label="Issued on" path={`documents.${index}.issuedOn`} type="date" value={document.issuedOn} onChange={(issuedOn) => setDocument(index, { issuedOn })} />
                <TextField label="Name shown" path={`documents.${index}.nameOnDocument`} value={document.nameOnDocument} onChange={(nameOnDocument) => setDocument(index, { nameOnDocument })} />
                <TextField label="Address shown" path={`documents.${index}.addressOnDocument`} value={document.addressOnDocument} onChange={(addressOnDocument) => setDocument(index, { addressOnDocument })} />
              </div>
              <button type="button" className="link" onClick={() => patch({ documents: documents.filter((_, position) => position !== index) })}>
                Remove document {index + 1}
              </button>
            </div>
          ))}
          <button type="button" className="button" disabled={documents.length >= 30} onClick={() => patch({ documents: [...documents, blankDocument()] })}>
            Add document
          </button>
        </fieldset>

        <fieldset className="card" disabled={busy}>
          <legend>Risk indicators</legend>
          <div className="form-grid">
            <SelectField label="Sanctions screening" path="riskIndicators.sanctionsScreening" value={risk.sanctionsScreening} options={['not_screened', 'clear', 'potential_match', 'confirmed_match']} onChange={(sanctionsScreening) => setRisk({ sanctionsScreening })} />
            <SelectField label="Politically exposed" path="riskIndicators.politicallyExposed" value={risk.politicallyExposed ? 'yes' : 'no'} options={['no', 'yes']} onChange={(value) => setRisk({ politicallyExposed: value === 'yes' })} />
            <SelectField label="Adverse media" path="riskIndicators.adverseMedia" value={risk.adverseMedia} options={['none', 'unconfirmed', 'confirmed']} onChange={(adverseMedia) => setRisk({ adverseMedia })} />
            <SelectField label="Cash usage" path="riskIndicators.cashIntensity" value={risk.cashIntensity} options={['low', 'medium', 'high']} onChange={(cashIntensity) => setRisk({ cashIntensity })} />
            <TextField label="Source of funds" path="riskIndicators.sourceOfFunds" value={risk.sourceOfFunds} onChange={(sourceOfFunds) => setRisk({ sourceOfFunds })} />
            <NumberField label="Expected monthly turnover" path="riskIndicators.expectedMonthlyTurnover" value={risk.expectedMonthlyTurnover} onChange={(expectedMonthlyTurnover) => setRisk({ expectedMonthlyTurnover })} />
            <ListField label="Transaction countries, separated by commas" path="riskIndicators.transactionCountries" upper value={risk.transactionCountries} onChange={(transactionCountries) => setRisk({ transactionCountries })} />
            <Field label="Applicant notes" path="applicantNotes" wide>
              <textarea rows={3} maxLength={2000} value={data.applicantNotes ?? ''} onChange={(event) => patch({ applicantNotes: event.target.value || null })} />
            </Field>
          </div>
        </fieldset>

        <div className="buttons">
          <button className="button primary" disabled={busy}>
            {busy ? 'Saving…' : 'Save case'}
          </button>
          <a className="button" href={caseId ? `#/cases/${caseId}` : '#/'}>
            Cancel
          </a>
        </div>
      </form>
    </Errors>
  );
}

function OccupationFields({ occupation, onChange }: { occupation: Occupation; onChange: (next: Occupation) => void }) {
  const income = (
    <NumberField label="Yearly income" path="occupation.annualIncome" value={occupation.annualIncome} onChange={(annualIncome) => onChange({ ...occupation, annualIncome })} />
  );
  return (
    <>
      <div className="form-grid">
        <SelectField label="Applicant type" path="occupation.kind" value={occupation.kind} options={['employed', 'company', 'not_working']} onChange={(kind) => onChange(blankOccupation(kind))} />
        {income}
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
      </div>
      {occupation.kind === 'company' && (
        <>
          <h3>Beneficial owners</h3>
          {occupation.beneficialOwners.map((owner, index) => {
            const setOwner = (change: Partial<typeof owner>) =>
              onChange({
                ...occupation,
                beneficialOwners: occupation.beneficialOwners.map((item, position) => (position === index ? { ...item, ...change } : item)),
              });
            return (
              <div key={index} className="repeat">
                <div className="form-grid">
                  <TextField label="Name" path={`occupation.beneficialOwners.${index}.name`} value={owner.name} onChange={(value) => setOwner({ name: value ?? '' })} />
                  <NumberField label="Ownership %" path={`occupation.beneficialOwners.${index}.ownershipPercent`} value={owner.ownershipPercent} onChange={(value) => setOwner({ ownershipPercent: value ?? 0 })} />
                </div>
                <button type="button" className="link" onClick={() => onChange({ ...occupation, beneficialOwners: occupation.beneficialOwners.filter((_, position) => position !== index) })}>
                  Remove owner {index + 1}
                </button>
              </div>
            );
          })}
          <button type="button" className="button" disabled={occupation.beneficialOwners.length >= 20} onClick={() => onChange({ ...occupation, beneficialOwners: [...occupation.beneficialOwners, { name: '', ownershipPercent: 0 }] })}>
            Add owner
          </button>
        </>
      )}
    </>
  );
}
