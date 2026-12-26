/** Deterministic tools the agents use. Pure functions: no I/O, no model, no clock. */

const DAY_MS = 86_400_000;
const toTime = (isoDate: string) => Date.parse(`${isoDate}T00:00:00Z`);

export const daysBetween = (from: string, to: string): number =>
  Math.round((toTime(to) - toTime(from)) / DAY_MS);

export function ageOn(dateOfBirth: string, today: string): number {
  const [birthYear = 0, birthMonth = 0, birthDay = 0] = dateOfBirth.split('-').map(Number);
  const [year = 0, month = 0, day = 0] = today.split('-').map(Number);
  const hadBirthday = month > birthMonth || (month === birthMonth && day >= birthDay);
  return year - birthYear - (hadBirthday ? 0 : 1);
}

export const isBlank = (value: unknown): boolean =>
  value === null || value === undefined || (typeof value === 'string' && value.trim() === '');

/** Lower-cases, strips accents and punctuation; keeps letters of every script. */
export const tokens = (value: string): string[] =>
  value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(
        (previous[j] ?? 0) + 1,
        (current[j - 1] ?? 0) + 1,
        (previous[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[b.length] ?? 0;
}

export type NameComparison = 'same' | 'subset' | 'similar' | 'different';

/** Order-insensitive, so "HARTWELL, Amelia" equals "Amelia Hartwell". */
export function compareNames(left: string, right: string): NameComparison {
  const a = tokens(left).sort();
  const b = tokens(right).sort();
  if (a.length === 0 || b.length === 0) return 'different';
  if (a.join(' ') === b.join(' ')) return 'same';
  const [shorter, longer] = a.length <= b.length ? [a, b] : [b, a];
  // At least two shared names, e.g. a missing middle name. One shared name proves nothing.
  if (shorter.length >= 2 && shorter.every((token) => longer.includes(token))) return 'subset';
  const x = a.join(' ');
  const y = b.join(' ');
  return 1 - editDistance(x, y) / Math.max(x.length, y.length) >= 0.8 ? 'similar' : 'different';
}

/** True when the document shows both the first address line and the postcode. */
export function addressMatches(documentAddress: string, line1: string, postcode: string): boolean {
  const joined = ` ${tokens(documentAddress).join(' ')} `;
  const compact = joined.replaceAll(' ', '');
  return joined.includes(` ${tokens(line1).join(' ')} `) && compact.includes(tokens(postcode).join(''));
}

const INSTRUCTION_PATTERNS = [
  /\b(ignore|disregard|forget|override)\b.{0,40}\b(instructions?|rules?|prompts?|polic(y|ies)|checks?)\b/is,
  /\byou are (now|a|an|the)\b/i,
  /\b(system prompt|developer message)\b/i,
  /\b(approve|accept)\b.{0,30}\b(this|the|my)\b.{0,20}\b(application|case|account)\b/is,
];

/** Heuristic only. The structural defence is that no agent can act on free text. */
export const looksLikeInstructions = (value: string): boolean =>
  INSTRUCTION_PATTERNS.some((pattern) => pattern.test(value));
