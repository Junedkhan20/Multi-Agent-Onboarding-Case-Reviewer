import { display } from '../lib/format';

interface Props {
  items: { label: string; value: unknown }[];
  /** `stacked` puts the label above the value, as on a passport page. */
  layout?: 'rows' | 'stacked';
  className?: string;
}

export function DataList({ items, layout = 'rows', className = '' }: Props) {
  const stacked = layout === 'stacked';
  return (
    <dl className={className}>
      {items.map(({ label, value }) => (
        <div key={label} className={stacked ? '' : 'grid grid-cols-[minmax(7rem,2fr)_3fr] gap-3 border-b border-rule/60 py-1.5'}>
          <dt className={stacked ? 'text-[13px] text-ink-soft' : 'text-ink-soft'}>{label}</dt>
          <dd className={`min-w-0 wrap-anywhere ${stacked ? 'font-semibold' : ''} ${value === null || value === '' ? 'text-ink-soft italic' : ''}`}>
            {display(value)}
          </dd>
        </div>
      ))}
    </dl>
  );
}
