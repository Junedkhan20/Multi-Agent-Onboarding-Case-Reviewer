import { DatePicker, Form, Input, InputNumber, Select } from 'antd';
import dayjs from 'dayjs';
import { createContext, type KeyboardEvent, type ReactNode, useContext } from 'react';
import type { FieldErrors } from '../../api';
import { countryName, humanise } from '../../lib/format';

/**
 * Enter picks a date, an option or a tag. The browser would also submit the form,
 * so forms pass this as onKeyDown. Enter in a plain text field still submits.
 */
export function keepEnterInPickers(event: KeyboardEvent<HTMLElement>): void {
  if (event.key === 'Enter' && (event.target as HTMLElement).closest('.ant-picker, .ant-select')) event.preventDefault();
}

/** Validation messages by field path. Every field below finds its own. */
export const FormErrors = createContext<FieldErrors>({});

interface FieldProps {
  label: string;
  /** Path in the case schema, for example "customer.fullName". Also used as the input's id. */
  path: string;
  hint?: string | null;
  wide?: boolean;
  children: ReactNode;
}

export function Field({ label, path, hint, wide = false, children }: FieldProps) {
  const errors = useContext(FormErrors);
  // Lists report errors per item ("transactionCountries.0"); show the first one on the list.
  const nested = Object.keys(errors).find((key) => key.startsWith(`${path}.`));
  const error = errors[path] ?? (nested ? errors[nested] : undefined);
  return (
    <Form.Item
      label={label}
      htmlFor={path}
      className={`${wide ? 'col-span-full' : ''} ${error || hint ? 'pb-3' : ''}`}
      {...(error ? { validateStatus: 'error' as const, help: error } : { help: hint ?? undefined })}
    >
      {children}
    </Form.Item>
  );
}

interface InputProps<T> {
  label: string;
  path: string;
  value: T;
  onChange: (value: T) => void;
}

/** An empty box becomes null, meaning "not provided". */
export const TextField = ({ label, path, value, onChange, type = 'text' }: InputProps<string | null> & { type?: 'text' | 'email' }) => (
  <Field label={label} path={path}>
    <Input id={path} type={type} value={value ?? ''} onChange={(event) => onChange(event.target.value || null)} />
  </Field>
);

export const TextAreaField = ({ label, path, value, onChange, maxLength }: InputProps<string | null> & { maxLength: number }) => (
  <Field label={label} path={path} wide>
    <Input.TextArea id={path} autoSize={{ minRows: 3, maxRows: 10 }} maxLength={maxLength} value={value ?? ''} onChange={(event) => onChange(event.target.value || null)} />
  </Field>
);

/** Takes a two-letter code and confirms it with the country's name. */
export const CountryField = ({ label, path, value, onChange }: InputProps<string | null>) => (
  <Field label={label} path={path}>
    <Input
      id={path}
      maxLength={2}
      placeholder="GB"
      value={value ?? ''}
      suffix={<span className="text-ink-soft">{countryName(value)}</span>}
      onChange={(event) => onChange(event.target.value.toUpperCase() || null)}
    />
  </Field>
);

export const DateField = ({ label, path, value, onChange }: InputProps<string | null>) => (
  <Field label={label} path={path}>
    <DatePicker
      id={path}
      className="w-full"
      format="YYYY-MM-DD"
      placeholder="YYYY-MM-DD"
      value={value ? dayjs(value) : null}
      onChange={(date) => onChange(date ? date.format('YYYY-MM-DD') : null)}
    />
  </Field>
);

export const NumberField = ({ label, path, value, onChange, max }: InputProps<number | null> & { max?: number }) => (
  <Field label={label} path={path}>
    <InputNumber<number>
      id={path}
      className="w-full"
      min={0}
      {...(max === undefined ? {} : { max })}
      value={value}
      onChange={(next) => onChange(typeof next === 'number' ? next : null)}
    />
  </Field>
);

export function SelectField<T extends string>({ label, path, value, onChange, options }: InputProps<T> & { options: readonly T[] }) {
  return (
    <Field label={label} path={path}>
      <Select<T>
        id={path}
        className="w-full"
        value={value}
        onChange={onChange}
        options={options.map((option) => ({ value: option, label: humanise(option) }))}
      />
    </Field>
  );
}

/** Free entries. Enter, a comma or leaving the field adds one. */
export const TagsField = ({ label, path, value, onChange, upperCase = false, hint }: InputProps<string[]> & { upperCase?: boolean; hint: string }) => (
  <Field label={label} path={path} hint={hint}>
    <Select
      id={path}
      mode="tags"
      className="w-full"
      open={false}
      suffixIcon={null}
      tokenSeparators={[',']}
      value={value}
      onChange={(next: string[]) => {
        const cleaned = next.map((item) => (upperCase ? item.trim().toUpperCase() : item.trim())).filter(Boolean);
        onChange([...new Set(cleaned)]);
      }}
    />
  </Field>
);
