import { type Occupation, OnboardingCaseData, type SupportingDocument } from '@onboarding/shared';
import type { FieldErrors } from '../../api';

const MAX_FILE_BYTES = 256 * 1024;

export function blankOccupation(kind: Occupation['kind']): Occupation {
  switch (kind) {
    case 'employed':
      return { kind, employerName: null, jobTitle: null, annualIncome: null };
    case 'company':
      return {
        kind,
        companyName: null,
        registrationNumber: null,
        countryOfIncorporation: 'GB',
        industry: null,
        annualIncome: null,
        beneficialOwners: [],
      };
    case 'not_working':
      return { kind, status: 'student', annualIncome: null };
  }
}

export const blankDocument = (): SupportingDocument => ({
  type: 'passport',
  fileName: 'document.pdf',
  status: 'verified',
  nameOnDocument: null,
  addressOnDocument: null,
  issuedOn: null,
});

export const blankCase = (): OnboardingCaseData => ({
  synthetic: true,
  title: '',
  submittedOn: new Date().toISOString().slice(0, 10),
  customer: {
    fullName: '',
    previousNames: [],
    dateOfBirth: '',
    nationality: 'GB',
    countryOfResidence: 'GB',
    email: null,
    phone: null,
  },
  identity: {
    documentType: 'passport',
    documentNumber: null,
    nameOnDocument: null,
    dateOfBirthOnDocument: null,
    issuingCountry: 'GB',
    expiryDate: null,
  },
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

export type Validation = { ok: true; data: OnboardingCaseData } | { ok: false; errors: FieldErrors };

/** The same schema the server uses, so both sides always agree. */
export function validateCase(value: unknown): Validation {
  const parsed = OnboardingCaseData.safeParse(value);
  if (parsed.success) return { ok: true, data: parsed.data };
  const errors: FieldErrors = {};
  for (const issue of parsed.error.issues) errors[issue.path.join('.')] ??= issue.message;
  return { ok: false, errors };
}

/** Reads an uploaded file. Throws an Error with a message for the user. */
export async function readCaseFile(file: File): Promise<OnboardingCaseData> {
  if (file.size > MAX_FILE_BYTES) throw new Error('The file is larger than 256 KB.');
  let content: unknown;
  try {
    content = JSON.parse(await file.text());
  } catch {
    throw new Error('The file is not valid JSON.');
  }
  const result = validateCase(content);
  if (result.ok) return result.data;
  const problems = Object.entries(result.errors).map(([path, text]) => `${path || 'file'}: ${text}`);
  throw new Error(`The file is not a valid case. ${problems.slice(0, 5).join('; ')}`);
}
