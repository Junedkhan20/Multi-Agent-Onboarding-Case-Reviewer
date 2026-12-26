import type { ReactNode } from 'react';

/** A titled list. Renders nothing when there are no items. */
export const BulletList = ({ title, items }: { title: string; items: ReactNode[] }) =>
  items.length === 0 ? null : (
    <div className="mt-4">
      <h3 className="mb-1 font-semibold">{title}</h3>
      <ul className="list-disc space-y-1 pl-5 marker:text-rose">
        {items.map((item, index) => (
          <li key={index}>{item}</li>
        ))}
      </ul>
    </div>
  );
