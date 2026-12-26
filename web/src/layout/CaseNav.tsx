import { PlusOutlined, SearchOutlined } from '@ant-design/icons';
import type { CaseSummary } from '@onboarding/shared';
import { Button, Input, Segmented, Skeleton } from 'antd';
import { useState } from 'react';
import { CASE_STATUS, type Tone } from '../lib/format';
import { paths } from '../lib/routes';

/** Lighter than the page inks, to stay readable on the cover. */
const DOT: Record<Tone, string> = {
  neutral: 'bg-foil-dim',
  info: 'bg-[#7cc4cf]',
  good: 'bg-[#7fd1a3]',
  warn: 'bg-[#f0b84f]',
  bad: 'bg-[#ff9a8f]',
};

type Filter = 'All' | 'Waiting' | 'Closed';
const matches: Record<Filter, (item: CaseSummary) => boolean> = {
  All: () => true,
  Waiting: (item) => item.status === 'awaiting_human',
  Closed: (item) => item.status === 'approved' || item.status === 'rejected',
};

export function CaseNav({ cases, selectedId }: { cases: CaseSummary[] | null; selectedId: string | null }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('All');
  const needle = query.trim().toLowerCase();
  const visible = cases?.filter(
    (item) =>
      matches[filter](item) &&
      `${item.applicantName} ${item.title} ${item.reference}`.toLowerCase().includes(needle),
  );

  return (
    <nav aria-label="Cases" className="mt-5 flex min-h-0 flex-1 flex-col">
      <Button type="primary" block href={paths.newCase} icon={<PlusOutlined />}>
        New case
      </Button>
      <Input
        className="mt-3"
        allowClear
        aria-label="Search cases"
        placeholder="Name, title or reference"
        prefix={<SearchOutlined />}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <Segmented<Filter> className="mt-3" block options={['All', 'Waiting', 'Closed']} value={filter} onChange={setFilter} />
      {!cases && <Skeleton active className="mt-4" />}
      <ul className="-mx-2 mt-3 min-h-0 flex-1 overflow-y-auto">
        {visible?.map((item) => (
          <li key={item.id}>
            <a
              href={paths.case(item.id)}
              aria-current={item.id === selectedId ? 'page' : undefined}
              className="block rounded-md border-l-3 border-transparent px-3 py-2 text-[#f7eaef] no-underline hover:bg-cover-lift focus-visible:-outline-offset-2 focus-visible:outline-foil aria-[current]:border-foil aria-[current]:bg-cover-deep"
            >
              <span className="block font-semibold">{item.applicantName}</span>
              <span className="block truncate text-[13px] text-foil-dim">{item.title}</span>
              <span className="mt-0.5 flex items-center gap-1.5 text-[13px]">
                <span className={`size-2 rounded-full ${DOT[CASE_STATUS[item.status].tone]}`} />
                {CASE_STATUS[item.status].label}
              </span>
            </a>
          </li>
        ))}
      </ul>
      {cases?.length === 0 && <p className="mt-3 text-foil-dim">No cases yet. Create one, or run the seed script.</p>}
      {cases !== null && cases.length > 0 && visible?.length === 0 && (
        <p className="mt-3 text-foil-dim">No case matches this search.</p>
      )}
    </nav>
  );
}
