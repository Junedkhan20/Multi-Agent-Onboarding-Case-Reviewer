import { useMemo } from 'react';

const SIZE = 200;
const POINTS = 220;

/** Small, stable string hash, so the same seed always draws the same pattern. */
const hash = (text: string): number => {
  let value = 2166136261;
  for (const character of text) value = Math.imul(value ^ character.charCodeAt(0), 16777619);
  // Mix the bits, because similar references would otherwise give similar values.
  value = Math.imul(value ^ (value >>> 16), 0x85ebca6b);
  value = Math.imul(value ^ (value >>> 13), 0xc2b2ae35);
  return (value ^ (value >>> 16)) >>> 0;
};

function drawRosette(seed: string): string[] {
  const value = hash(seed);
  // Every bit of the hash shapes the drawing, so two seeds are very unlikely to look the same.
  const petals = 5 + (value & 7);
  const ripple = petals * (2 + ((value >>> 3) & 3));
  const depth = 0.14 + 0.14 * (((value >>> 5) & 0x3fff) / 0x3fff);
  const rippleDepth = 0.03 + 0.05 * ((value >>> 19) / 0x1fff);
  const layers = 9;
  return Array.from({ length: layers }, (_, layer) => {
    const phase = (layer / layers) * ((2 * Math.PI) / petals);
    const points = Array.from({ length: POINTS + 1 }, (_, step) => {
      const angle = (step / POINTS) * 2 * Math.PI;
      const radius =
        SIZE *
        0.48 *
        (1 - depth - rippleDepth + depth * Math.cos(petals * angle + phase * petals) + rippleDepth * Math.sin(ripple * angle - phase));
      return `${(SIZE / 2 + radius * Math.cos(angle)).toFixed(1)} ${(SIZE / 2 + radius * Math.sin(angle)).toFixed(1)}`;
    });
    return `M${points.join('L')}Z`;
  });
}

interface Props {
  /** For example a case reference: the same seed always gives the same pattern. */
  seed: string;
  className?: string;
}

/** A security-print rosette. Decorative, so it is hidden from assistive technology. */
export function Rosette({ seed, className = '' }: Props) {
  const layers = useMemo(() => drawRosette(seed), [seed]);
  return (
    <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className={className} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={0.7}>
      {layers.map((path, index) => (
        <path key={index} d={path} />
      ))}
    </svg>
  );
}
