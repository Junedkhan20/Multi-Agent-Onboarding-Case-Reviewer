const WIDTH = 1200;
const HEIGHT = 240;

const wave = (offset: number, phase: number, frequency: number): string => {
  const points = Array.from({ length: 121 }, (_, step) => {
    const x = (step / 120) * WIDTH;
    const swell = Math.sin((step / 120) * Math.PI * 2 + phase);
    const y = offset + 26 * swell * Math.sin((step / 120) * Math.PI * frequency + phase * 2);
    return `${x.toFixed(0)} ${y.toFixed(1)}`;
  });
  return `M${points.join('L')}`;
};

const ROSE = Array.from({ length: 16 }, (_, line) => wave(15 * line + 8, line * 0.16, 7));
const SEA = Array.from({ length: 16 }, (_, line) => wave(15 * line + 8, 1.4 - line * 0.13, 5));

/** Fine two-ink line work, as printed behind the text of a passport page. Decorative. */
export const Guilloche = ({ className = '' }: { className?: string }) => (
  <svg
    viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
    preserveAspectRatio="xMidYMid slice"
    className={`pointer-events-none absolute inset-0 size-full ${className}`}
    aria-hidden="true"
    fill="none"
    strokeWidth={0.8}
  >
    <g className="stroke-rose/30">{ROSE.map((path, index) => <path key={index} d={path} />)}</g>
    <g className="stroke-sea/25">{SEA.map((path, index) => <path key={index} d={path} />)}</g>
  </svg>
);
