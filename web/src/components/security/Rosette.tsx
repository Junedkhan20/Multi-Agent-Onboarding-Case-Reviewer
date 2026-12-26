import { useMemo } from 'react';

const SIZE = 200;
const POINTS = 220;

/** Small, stable string hash, so the same seed always draws the same pattern. */
const hash = (text: string): number => {
  let value = 2166136261;
  for (const character of text) value = Math.imul(value ^ character.charCodeAt(0), 16777619);
  return value >>> 0;
};

function drawRosette(seed: string): string[] {
  const value = hash(seed);
  const petals = 5 + (value % 8);
  const ripple = petals * (2 + ((value >>> 4) % 3));
  const depth = 0.16 + ((value >>> 8) % 12) / 100;
  const layers = 9;
  return Array.from({ length: layers }, (_, layer) => {
    const phase = (layer / layers) * ((2 * Math.PI) / petals);
    const points = Array.from({ length: POINTS + 1 }, (_, step) => {
      const angle = (step / POINTS) * 2 * Math.PI;
      const radius =
        SIZE * 0.48 * (1 - depth - 0.05 + depth * Math.cos(petals * angle + phase * petals) + 0.05 * Math.sin(ripple * angle - phase));
      return `${(SIZE / 2 + radius * Math.cos(angle)).toFixed(1)} ${(SIZE / 2 + radius * Math.sin(angle)).toFixed(1)}`;
    });
    return `M${points.join('L')}Z`;
  });
}

interface Props {
  /** For example a case reference: every case gets its own pattern. */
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
