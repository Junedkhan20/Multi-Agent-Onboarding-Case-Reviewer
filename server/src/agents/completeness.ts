import {
  CompletenessReport,
  type DocumentType,
  type Occupation,
  type OnboardingCaseData,
  type Signal,
  severityRank,
} from '@onboarding/shared';
import { daysBetween, isBlank } from './tools';
import { type Agent, pluralise, reviewFindings } from './types';

const MAX_ADDRESS_PROOF_AGE_DAYS = 90;
const EXPIRY_WARNING_DAYS = 30;

/** Presence flags and dates only: this agent never receives names, numbers or addresses. */
export interface CompletenessInput {
  today: string;
  submittedOn: string;
  occupationKind: Occupation['kind'];
  identityDocumentType: DocumentType;
  identityExpiryDate: string | null;
  fieldsPresent: Record<string, boolean>;
  documents: { type: DocumentType; status: 'verified' | 'unverified' | 'illegible'; issuedOn: string | null }[];
}

export function toCompletenessInput(data: OnboardingCaseData, today: string): CompletenessInput {
  const { customer, identity, address, occupation, riskIndicators } = data;
  const fields: Record<string, unknown> = {
    'customer.email': customer.email,
    'identity.documentNumber': identity.documentNumber,
    'identity.nameOnDocument': identity.nameOnDocument,
    'identity.dateOfBirthOnDocument': identity.dateOfBirthOnDocument,
    'identity.issuingCountry': identity.issuingCountry,
    'identity.expiryDate': identity.expiryDate,
    'address.line1': address.line1,
    'address.city': address.city,
    'address.postcode': address.postcode,
    'occupation.annualIncome': occupation.annualIncome,
    'riskIndicators.sourceOfFunds': riskIndicators.sourceOfFunds,
    'riskIndicators.expectedMonthlyTurnover': riskIndicators.expectedMonthlyTurnover,
  };
  if (occupation.kind === 'employed') {
    fields['occupation.employerName'] = occupation.employerName;
    fields['occupation.jobTitle'] = occupation.jobTitle;
  } else if (occupation.kind === 'company') {
    fields['occupation.companyName'] = occupation.companyName;
    fields['occupation.registrationNumber'] = occupation.registrationNumber;
    fields['occupation.industry'] = occupation.industry;
    fields['occupation.beneficialOwners'] = occupation.beneficialOwners.length > 0 ? 'present' : null;
  }
  return {
    today,
    submittedOn: data.submittedOn,
    occupationKind: occupation.kind,
    identityDocumentType: identity.documentType,
    identityExpiryDate: identity.expiryDate,
    fieldsPresent: Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, !isBlank(value)])),
    documents: data.documents.map(({ type, status, issuedOn }) => ({ type, status, issuedOn })),
  };
}

const OCCUPATION_DOCUMENTS: Record<Occupation['kind'], DocumentType[]> = {
  employed: ['proof_of_income'],
  company: ['company_registration', 'beneficial_ownership'],
  not_working: [],
};

const label = (type: string) => type.replaceAll('_', ' ');

const missingFieldsOf = (input: CompletenessInput) =>
  Object.keys(input.fieldsPresent).filter((field) => !input.fieldsPresent[field]);

function checkDocuments(input: CompletenessInput): { signals: Signal[]; missing: DocumentType[] } {
  const signals: Signal[] = [];
  const missing: DocumentType[] = [];
  const required: DocumentType[] = [
    input.identityDocumentType,
    'proof_of_address',
    ...OCCUPATION_DOCUMENTS[input.occupationKind],
  ];
  for (const type of required) {
    const copies = input.documents.filter((document) => document.type === type);
    // With several copies on file, the best one counts.
    const legible = copies.filter((copy) => copy.status !== 'illegible');
    if (legible.length === 0) {
      missing.push(type);
      signals.push({
        id: `DOC.MISSING.${type}`,
        severity: 'high',
        title: copies.length ? `Illegible ${label(type)}` : `Missing ${label(type)}`,
        detail: copies.length
          ? `Every ${label(type)} on file is illegible, so it cannot be relied on.`
          : `A ${label(type)} is mandatory for this application and is not on file.`,
      });
      continue;
    }
    if (!legible.some((copy) => copy.status === 'verified')) {
      signals.push({
        id: `DOC.UNVERIFIED.${type}`,
        severity: 'medium',
        title: `Unverified ${label(type)}`,
        detail: `The ${label(type)} on file has not been verified.`,
      });
    }
    if (type === 'proof_of_address') {
      const ages = legible.flatMap((copy) => (copy.issuedOn ? [daysBetween(copy.issuedOn, input.submittedOn)] : []));
      if (!ages.some((age) => age >= 0 && age <= MAX_ADDRESS_PROOF_AGE_DAYS)) {
        signals.push({
          id: 'DOC.STALE.proof_of_address',
          severity: 'medium',
          title: 'Proof of address is not recent',
          detail: `No proof of address was issued within the ${MAX_ADDRESS_PROOF_AGE_DAYS} days before submission.`,
        });
      }
    }
  }
  return { signals, missing };
}

export const completenessAgent: Agent<CompletenessInput, CompletenessReport> = {
  descriptor: {
    id: 'document_completeness',
    name: 'Document Completeness Agent',
    role: 'Specialist',
    goal: 'Decide whether the file holds everything needed to review this type of applicant.',
    receives: 'Document types, statuses and dates, plus which fields are filled in (never their values)',
    produces: 'CompletenessReport: missing documents, missing fields, findings, confidence',
  },
  instructions: `You are the Document Completeness Agent in a bank onboarding review.
Goal: decide whether the file holds everything needed to review this type of applicant.
You do not judge identity or risk; other agents do.
"missingDocuments" and "missingFields" must equal the lists in the evidence facts.
"isComplete" is true only when both lists are empty.`,
  outputSchema: CompletenessReport,

  investigate(input) {
    const { signals, missing } = checkDocuments(input);
    const missingFields = missingFieldsOf(input);
    for (const field of missingFields) {
      signals.push({
        id: `FIELD.MISSING.${field}`,
        severity: 'medium',
        title: `Missing field: ${field}`,
        detail: `"${field}" is empty on the application.`,
      });
    }
    if (input.identityExpiryDate) {
      const daysLeft = daysBetween(input.today, input.identityExpiryDate);
      if (daysLeft < 0) {
        signals.push({
          id: 'DOC.EXPIRED.identity',
          severity: 'high',
          title: 'Identity document has expired',
          detail: `The identity document expired on ${input.identityExpiryDate}.`,
        });
      } else if (daysLeft <= EXPIRY_WARNING_DAYS) {
        signals.push({
          id: 'DOC.EXPIRING.identity',
          severity: 'low',
          title: 'Identity document expires soon',
          detail: `The identity document expires on ${input.identityExpiryDate}.`,
        });
      }
    }
    if (daysBetween(input.today, input.submittedOn) > 1) {
      signals.push({
        id: 'FIELD.FUTURE.submittedOn',
        severity: 'medium',
        title: 'Submission date is in the future',
        detail: `The case says it was submitted on ${input.submittedOn}.`,
      });
    }
    return { signals, facts: { missingDocuments: missing, missingFields } };
  },

  review(output, input, evidence) {
    const problems = reviewFindings(output.findings, evidence.signals);
    const sameSet = (a: string[], b: string[]) => [...a].sort().join('|') === [...b].sort().join('|');
    const { missing } = checkDocuments(input);
    const missingFields = missingFieldsOf(input);
    if (!sameSet(output.missingDocuments, missing)) {
      problems.push(`missingDocuments must be exactly [${missing.join(', ')}].`);
    }
    if (!sameSet(output.missingFields, missingFields)) {
      problems.push(`missingFields must be exactly [${missingFields.join(', ')}].`);
    }
    if (output.isComplete !== (missing.length + missingFields.length === 0)) {
      problems.push('isComplete contradicts the missing items.');
    }
    return problems;
  },

  mock(input, evidence) {
    const { missing } = checkDocuments(input);
    const missingFields = missingFieldsOf(input);
    const isComplete = missing.length + missingFields.length === 0;
    const serious = evidence.signals.filter((signal) => severityRank(signal.severity) >= severityRank('medium'));
    return {
      summary: isComplete
        ? serious.length
          ? `All mandatory items are on file, with ${pluralise(serious.length, 'quality issue')}.`
          : 'All mandatory documents and fields are present and usable.'
        : `The file is incomplete: ${pluralise(missing.length, 'document')} and ${pluralise(missingFields.length, 'field')} missing.`,
      findings: evidence.signals,
      confidence: 0.97,
      isComplete,
      missingDocuments: missing,
      missingFields,
    };
  },
};
