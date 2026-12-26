import type { Tone } from '../../lib/format';

const INK: Record<Tone, string> = {
  neutral: 'text-ink-soft',
  info: 'text-sea',
  good: 'text-ok',
  warn: 'text-hold',
  bad: 'text-stop',
};

interface Props {
  title: string;
  lines: string[];
  tone: Tone;
}

/** The mark of a decision that was made. Recommendations never get a stamp. */
export const Stamp = ({ title, lines, tone }: Props) => (
  <div className={`inline-block max-w-full animate-stamp mix-blend-multiply ${INK[tone]}`} data-testid="stamp">
    <div className="rounded-lg border-[3px] border-current p-[3px]">
      <div className="rounded border border-current px-4 py-2 text-center">
        <p className="engraved text-xl leading-tight uppercase">{title}</p>
        {lines.map((text) => (
          <p key={text} className="font-mono text-xs leading-5 break-words">
            {text}
          </p>
        ))}
      </div>
    </div>
  </div>
);
