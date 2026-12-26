import {
  type ClarificationRequest,
  type DocumentType,
  IdentityReport,
  type OnboardingCaseData,
  type Signal,
  severityRank,
} from '@onboarding/shared';
import { addressMatches, ageOn, compareNames, isBlank } from './tools';
import { type Agent, pluralise, reviewFindings, worstSeverity } from './types';

/** The one finding this agent can re-examine when another agent asks. */
export const NAME_VARIATION = 'ID.NAME_VARIATION';
const MINIMUM_AGE = 18;

export interface IdentityInput {
  today: string;
  declared: {
    fullName: string;
    previousNames: string[];
    dateOfBirth: string;
    addressLine1: string | null;
    postcode: string | null;
    companyName: string | null;
  };
  identityDocument: { type: DocumentType; name: string | null; dateOfBirth: string | null };
  documents: { type: DocumentType; usable: boolean; verified: boolean; name: string | null; address: string | null }[];
  /** Set when the Recommendation Agent sent a question back. */
  clarification: ClarificationRequest | null;
}

export function toIdentityInput(
  data: OnboardingCaseData,
  today: string,
  clarification: ClarificationRequest | null,
): IdentityInput {
  return {
    today,
    declared: {
      fullName: data.customer.fullName,
      previousNames: data.customer.previousNames,
      dateOfBirth: data.customer.dateOfBirth,
      addressLine1: data.address.line1,
      postcode: data.address.postcode,
      companyName: data.occupation.kind === 'company' ? data.occupation.companyName : null,
    },
    identityDocument: {
      type: data.identity.documentType,
      name: data.identity.nameOnDocument,
      dateOfBirth: data.identity.dateOfBirthOnDocument,
    },
    documents: data.documents.map((document) => ({
      type: document.type,
      usable: document.status !== 'illegible',
      verified: document.status === 'verified',
      name: document.nameOnDocument,
      address: document.addressOnDocument,
    })),
    clarification,
  };
}

const IDENTITY_TYPES: readonly DocumentType[] = ['passport', 'national_id', 'driving_licence'];

/** Tool used on the clarification pass: do independent verified documents carry the declared name? */
function corroborateName(input: IdentityInput): { corroborated: boolean; sources: string[] } {
  const sources = input.documents
    .filter((document) => !IDENTITY_TYPES.includes(document.type) && document.type !== 'company_registration')
    .filter((document) => document.verified && !isBlank(document.name))
    .filter((document) => compareNames(document.name ?? '', input.declared.fullName) === 'same')
    .map((document) => document.type);
  return {
    corroborated: sources.length > 0 && input.identityDocument.dateOfBirth === input.declared.dateOfBirth,
    sources,
  };
}

function checkName(input: IdentityInput): Signal[] {
  const { declared, identityDocument, clarification } = input;
  if (isBlank(identityDocument.name)) {
    return [
      {
        id: 'ID.NAME_UNVERIFIABLE',
        severity: 'medium',
        title: 'Name cannot be verified',
        detail: 'The identity document has no recorded name to compare with the application.',
      },
    ];
  }
  const documentName = identityDocument.name ?? '';
  const comparison = compareNames(declared.fullName, documentName);
  if (comparison === 'same') return [];

  const previousName = declared.previousNames.some((name) => compareNames(name, documentName) === 'same');
  if (!previousName && comparison === 'different') {
    return [
      {
        id: 'ID.NAME_MISMATCH',
        severity: 'high',
        title: 'Name does not match the identity document',
        detail: `The application says "${declared.fullName}" but the identity document says "${documentName}".`,
      },
    ];
  }
  const explanation = previousName
    ? 'the document carries a declared previous name'
    : comparison === 'subset'
      ? 'one of the names leaves out part of the other'
      : 'the spellings are close but not equal';

  if (clarification?.findingId === NAME_VARIATION) {
    const { corroborated, sources } = corroborateName(input);
    // A near-miss spelling could be another person, so documents alone never clear it.
    const resolved = corroborated && (previousName || comparison === 'subset');
    return [
      resolved
        ? {
            id: NAME_VARIATION,
            severity: 'low',
            title: 'Name variation explained',
            detail: `On re-examination ${explanation}, the date of birth agrees, and the declared name appears on: ${sources.join(', ').replaceAll('_', ' ')}.`,
          }
        : {
            id: NAME_VARIATION,
            severity: 'high',
            title: 'Name variation could not be explained',
            detail: `On re-examination ${explanation}, but the other documents do not settle it.`,
          },
    ];
  }
  return [
    {
      id: NAME_VARIATION,
      severity: 'medium',
      title: 'Name differs from the identity document',
      detail: `"${declared.fullName}" versus "${documentName}": ${explanation}. Not yet corroborated.`,
    },
  ];
}

function checkDates({ declared, identityDocument, today }: IdentityInput): Signal[] {
  const signals: Signal[] = [];
  if (!identityDocument.dateOfBirth) {
    signals.push({
      id: 'ID.DOB_UNVERIFIABLE',
      severity: 'medium',
      title: 'Date of birth cannot be verified',
      detail: 'The identity document has no recorded date of birth.',
    });
  } else if (identityDocument.dateOfBirth !== declared.dateOfBirth) {
    signals.push({
      id: 'ID.DOB_MISMATCH',
      severity: 'high',
      title: 'Date of birth does not match',
      detail: `The application says ${declared.dateOfBirth} but the identity document says ${identityDocument.dateOfBirth}.`,
    });
  }
  const age = ageOn(declared.dateOfBirth, today);
  if (age < 0 || age > 120) {
    signals.push({
      id: 'ID.DOB_IMPOSSIBLE',
      severity: 'high',
      title: 'Date of birth is not plausible',
      detail: `The declared date of birth ${declared.dateOfBirth} gives an impossible age.`,
    });
  } else if (age < MINIMUM_AGE) {
    signals.push({
      id: 'ID.UNDERAGE',
      severity: 'critical',
      title: 'Applicant is under age',
      detail: `The applicant is ${age}; the minimum age is ${MINIMUM_AGE}.`,
    });
  }
  return signals;
}

function checkSupportingDocuments({ declared, identityDocument, documents }: IdentityInput): Signal[] {
  const signals: Signal[] = [];
  documents.forEach((document, index) => {
    if (!document.usable) return;
    const type = document.type.replaceAll('_', ' ');
    if (!isBlank(document.name)) {
      const name = document.name ?? '';
      const isIdentity = document.type === identityDocument.type;
      const accepted =
        document.type === 'company_registration'
          ? [declared.companyName]
          : isIdentity
            ? [identityDocument.name]
            : [declared.fullName, ...declared.previousNames];
      const known = accepted.filter((candidate): candidate is string => !isBlank(candidate));
      if (known.length > 0 && !known.some((candidate) => ['same', 'subset'].includes(compareNames(candidate, name)))) {
        signals.push({
          id: `ID.DOCUMENT_NAME.${document.type}.${index + 1}`,
          severity: isIdentity ? 'high' : 'medium',
          title: `Name on ${type} does not match`,
          detail: `The ${type} carries "${name}", which is not a name given on the application.`,
        });
      }
    }
    if (document.type === 'proof_of_address' && declared.addressLine1 && declared.postcode) {
      if (isBlank(document.address)) {
        signals.push({
          id: `ID.ADDRESS_UNVERIFIABLE.${index + 1}`,
          severity: 'medium',
          title: 'Address cannot be verified',
          detail: 'The proof of address has no recorded address.',
        });
      } else if (!addressMatches(document.address ?? '', declared.addressLine1, declared.postcode)) {
        signals.push({
          id: `ID.ADDRESS_MISMATCH.${index + 1}`,
          severity: 'medium',
          title: 'Address does not match the proof of address',
          detail: 'The first line or postcode on the proof of address differs from the application.',
        });
      }
    }
  });
  return signals;
}

const matchFor = (items: readonly { severity: Signal['severity'] }[]): IdentityReport['overallMatch'] => {
  const worst = worstSeverity(items);
  return worst >= severityRank('high') ? 'mismatch' : worst >= severityRank('medium') ? 'partial' : 'match';
};

export const identityAgent: Agent<IdentityInput, IdentityReport> = {
  descriptor: {
    id: 'identity_consistency',
    name: 'Identity Consistency Agent',
    role: 'Specialist',
    goal: 'Decide whether every source describes the same, eligible person.',
    receives: 'Declared identity and address, names and addresses on documents, optional clarification question',
    produces: 'IdentityReport: overall match, findings, confidence',
  },
  instructions: `You are the Identity Consistency Agent in a bank onboarding review.
Goal: decide whether every source describes the same, eligible person.
You do not judge missing paperwork or financial risk; other agents do.
"overallMatch" is "mismatch" when any finding is high or critical, "partial" when the worst is medium, otherwise "match".
When the input holds a clarification question, answer it in the summary using the evidence.`,
  outputSchema: IdentityReport,

  investigate(input) {
    return {
      signals: [...checkName(input), ...checkDates(input), ...checkSupportingDocuments(input)],
      facts: input.clarification ? { corroboration: corroborateName(input) } : {},
    };
  },

  review(output, _input, evidence) {
    const problems = reviewFindings(output.findings, evidence.signals);
    const expected = matchFor(output.findings);
    if (output.overallMatch !== expected) {
      problems.push(`overallMatch must be "${expected}" given the finding severities.`);
    }
    return problems;
  },

  mock(input, evidence) {
    const overallMatch = matchFor(evidence.signals);
    const variation = evidence.signals.find((signal) => signal.id === NAME_VARIATION);
    const summaries = {
      match: 'All sources describe the same person.',
      partial: `The sources mostly agree, with ${pluralise(evidence.signals.length, 'point')} to settle.`,
      mismatch: 'The sources conflict on who the applicant is, or the applicant is not eligible.',
    };
    return {
      summary: input.clarification && variation ? variation.detail : summaries[overallMatch],
      findings: evidence.signals,
      confidence: overallMatch === 'partial' ? 0.75 : 0.94,
      overallMatch,
    };
  },
};
