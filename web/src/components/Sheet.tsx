import type { ReactNode } from 'react';

interface Props {
  title?: string;
  /** Shown at the end of the title row, for example a button. */
  extra?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** The standard page surface. */
export const Sheet = ({ title, extra, className = '', children }: Props) => (
  <section className={`min-w-0 rounded-lg border border-rule bg-sheet p-5 ${className}`}>
    {(title || extra) && (
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        {title && <h2 className="engraved text-lg">{title}</h2>}
        {extra}
      </div>
    )}
    {children}
  </section>
);
