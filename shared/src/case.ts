import { z } from 'zod';

/**
 * The onboarding case as it arrives at intake.
 *
 * Two kinds of "missing" are kept apart on purpose:
 *  - a malformed payload (wrong type, unknown key, impossible date) is rejected at the API;
 *  - a well-formed case with gaps (null / empty values) is accepted, because
 *    finding those gaps is the Document Completeness Agent's job.
 */

const isRealDate = (value: string): boolean => {
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};

export const IsoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a date (YYYY-MM-DD)')
  .refine(isRealDate, 'Not a real calendar date');

export const CountryCode = z.string().regex(/^[A-Z]{2}$/, 'Use a two-letter country code, e.g. GB');

const text = (max = 200) => z.string().trim().max(max);
const optionalText = (max = 200) => text(max).nullable();

export const IdentityDocumentType = z.enum(['passport', 'national_id', 'driving_licence']);
export type IdentityDocumentType = z.infer<typeof IdentityDocumentType>;

export const DocumentType = z.enum([
  'passport',
  'national_id',
  'driving_licence',
  'proof_of_address',
  'proof_of_income',
  'company_registration',
  'beneficial_ownership',
]);
export type DocumentType = z.infer<typeof DocumentType>;

export const CustomerProfile = z.strictObject({
  fullName: text().min(1, 'Full name is required'),
  previousNames: z.array(text().min(1)).max(10),
  dateOfBirth: IsoDate,
  nationality: CountryCode,
  countryOfResidence: CountryCode,
  email: optionalText(),
  phone: optionalText(40),
});

export const IdentityDetails = z.strictObject({
  documentType: IdentityDocumentType,
  documentNumber: optionalText(60),
  nameOnDocument: optionalText(),
  dateOfBirthOnDocument: IsoDate.nullable(),
  issuingCountry: CountryCode.nullable(),
  expiryDate: IsoDate.nullable(),
});

export const AddressDetails = z.strictObject({
  line1: optionalText(),
  city: optionalText(),
  postcode: optionalText(20),
  country: CountryCode,
});

export const Occupation = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('employed'),
    employerName: optionalText(),
    jobTitle: optionalText(),
    annualIncome: z.number().nonnegative().max(1e10).nullable(),
  }),
  z.strictObject({
    kind: z.literal('company'),
    companyName: optionalText(),
    registrationNumber: optionalText(60),
    countryOfIncorporation: CountryCode,
    industry: optionalText(),
    annualIncome: z.number().nonnegative().max(1e10).nullable(),
    beneficialOwners: z
      .array(z.strictObject({ name: text().min(1), ownershipPercent: z.number().min(0).max(100) }))
      .max(20),
  }),
  z.strictObject({
    kind: z.literal('not_working'),
    status: z.enum(['student', 'retired', 'unemployed']),
    annualIncome: z.number().nonnegative().max(1e10).nullable(),
  }),
]);
export type Occupation = z.infer<typeof Occupation>;

export const SupportingDocument = z.strictObject({
  type: DocumentType,
  fileName: text().min(1, 'File name is required'),
  status: z.enum(['verified', 'unverified', 'illegible']),
  nameOnDocument: optionalText(),
  addressOnDocument: optionalText(400),
  issuedOn: IsoDate.nullable(),
});
export type SupportingDocument = z.infer<typeof SupportingDocument>;

export const RiskIndicators = z.strictObject({
  sanctionsScreening: z.enum(['clear', 'potential_match', 'confirmed_match', 'not_screened']),
  politicallyExposed: z.boolean(),
  adverseMedia: z.enum(['none', 'unconfirmed', 'confirmed']),
  sourceOfFunds: optionalText(500),
  expectedMonthlyTurnover: z.number().nonnegative().max(1e10).nullable(),
  cashIntensity: z.enum(['low', 'medium', 'high']),
  transactionCountries: z.array(CountryCode).max(50),
});

export const OnboardingCaseData = z.strictObject({
  /** Hard stop against real customer data entering the demo. */
  synthetic: z.literal(true, 'Only synthetic cases are accepted: set "synthetic" to true'),
  title: text(120).min(1, 'Title is required'),
  submittedOn: IsoDate,
  customer: CustomerProfile,
  identity: IdentityDetails,
  address: AddressDetails,
  occupation: Occupation,
  documents: z.array(SupportingDocument).max(30),
  riskIndicators: RiskIndicators,
  /** Free text typed by the applicant. Always treated as untrusted. */
  applicantNotes: optionalText(2000),
});
export type OnboardingCaseData = z.infer<typeof OnboardingCaseData>;

export const CaseStatus = z.enum([
  'new',
  'in_review',
  'awaiting_human',
  'approved',
  'rejected',
  'info_requested',
  'review_failed',
]);
export type CaseStatus = z.infer<typeof CaseStatus>;

/** Once a case is here, neither its data nor its outcome may change. */
export const FINAL_CASE_STATUSES: readonly CaseStatus[] = ['approved', 'rejected'];
