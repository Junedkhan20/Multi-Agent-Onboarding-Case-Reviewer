const WIDTH = 44;

const encode = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '<');

const line = (...parts: string[]): string => parts.map(encode).join('<<').slice(0, WIDTH).padEnd(WIDTH, '<');

/** Decorative machine-readable zone. It repeats facts shown elsewhere, so it is hidden from screen readers. */
export const MrzStrip = ({ lines }: { lines: string[][] }) => (
  <div aria-hidden="true" className="overflow-hidden border-t border-rule bg-sheet/85 px-5 py-2.5 font-mono text-[13px] leading-6 tracking-[0.18em] whitespace-pre text-ink-soft select-none">
    {lines.map((parts, index) => (
      <div key={index}>{line(...parts)}</div>
    ))}
  </div>
);
