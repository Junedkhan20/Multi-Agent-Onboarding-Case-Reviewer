import { percent } from '../lib/format';

interface Props {
  value: number;
  /** Minimum for automatic approval. Leave it out when the outcome is not an approval. */
  threshold?: number | undefined;
}

export function ConfidenceMeter({ value, threshold }: Props) {
  const fill = threshold === undefined ? 'bg-sea' : value >= threshold ? 'bg-ok' : 'bg-hold';
  return (
    <div className="w-52">
      <p className="text-ink-soft">
        Confidence <strong className="text-ink">{percent(value)}</strong>
      </p>
      <div className="relative mt-1 h-2 rounded-full bg-rule" aria-hidden="true">
        <div className={`h-full rounded-full ${fill}`} style={{ width: percent(value) }} />
        {threshold !== undefined && <div className="absolute -top-1 h-4 w-0.5 bg-ink" style={{ left: percent(threshold) }} />}
      </div>
      {threshold !== undefined && (
        <p className="mt-1.5 text-[13px] text-ink-soft">Automatic approval needs {percent(threshold)}</p>
      )}
    </div>
  );
}
