import type { ReactNode } from 'react';

export const FormSection = ({ title, children }: { title: string; children: ReactNode }) => (
  <fieldset className="mb-5 min-w-0 rounded-lg border border-rule bg-sheet px-5 pt-4 pb-3">
    {/* Floated, so the title sits inside the sheet and not on its border. */}
    <legend className="engraved float-left mb-3 w-full border-0 p-0 text-lg text-ink">{title}</legend>
    <div className="clear-both">{children}</div>
  </fieldset>
);

export const FieldGrid = ({ children }: { children: ReactNode }) => (
  <div className="grid grid-cols-1 gap-x-5 sm:grid-cols-2 xl:grid-cols-3">{children}</div>
);

interface RepeatedProps {
  /** For example "document": used in the remove button. */
  noun: string;
  index: number;
  onRemove: () => void;
  children: ReactNode;
}

/** One entry of a list the user can add to. */
export const RepeatedItem = ({ noun, index, onRemove, children }: RepeatedProps) => (
  <div className="mb-4 rounded-md border border-dashed border-rule bg-page/50 px-4 pt-3 pb-2">
    <FieldGrid>{children}</FieldGrid>
    <button type="button" className="mb-2 cursor-pointer text-stop underline" onClick={onRemove}>
      Remove {noun} {index + 1}
    </button>
  </div>
);
