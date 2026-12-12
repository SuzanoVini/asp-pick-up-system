import type { ReactNode } from 'react';
import type { FieldBinding } from '@/asp/_hooks/useRecordForm';
import { FormField } from '../FormField';

const inputClass =
  'w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-[var(--color-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--color-primary)]';

interface LabelProps {
  label: string;
  required?: boolean;
}

interface TextFieldProps extends FieldBinding, LabelProps {
  type?: 'text' | 'date' | 'time' | 'tel' | 'email' | 'number';
  min?: number;
  placeholder?: string;
}

export function TextField({
  label,
  required,
  error,
  onChange,
  type = 'text',
  ...input
}: TextFieldProps) {
  return (
    <FormField label={label} required={required} error={error}>
      <input
        {...input}
        type={type}
        aria-label={label}
        onChange={(event) => onChange(event.target.value)}
        className={inputClass}
      />
    </FormField>
  );
}

export function TextAreaField({
  label,
  error,
  onChange,
  ...input
}: FieldBinding & LabelProps & { placeholder?: string }) {
  return (
    <FormField label={label} error={error}>
      <textarea
        {...input}
        rows={2}
        aria-label={label}
        onChange={(event) => onChange(event.target.value)}
        className={inputClass}
      />
    </FormField>
  );
}

interface SelectFieldProps extends FieldBinding, LabelProps {
  options: readonly { value: string; label: string }[];
  placeholder?: string;
}

export function SelectField({
  label,
  required,
  error,
  value,
  onChange,
  options,
  placeholder,
}: SelectFieldProps) {
  return (
    <FormField label={label} required={required} error={error}>
      <select
        value={value}
        aria-label={label}
        onChange={(event) => onChange(event.target.value)}
        className={inputClass}
      >
        {placeholder && <option value="">{placeholder}</option>}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </FormField>
  );
}

interface CheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
}

export function Checkbox({ checked, onChange, children }: CheckboxProps) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="h-4 w-4 rounded border-gray-300"
      />
      <span className="text-sm text-gray-700">{children}</span>
    </label>
  );
}

interface CheckboxListProps extends LabelProps {
  items: readonly string[];
  selected: readonly string[];
  onToggle: (item: string) => void;
  error?: string[] | undefined;
}

export function CheckboxList(props: CheckboxListProps) {
  return (
    <FormField label={props.label} required={props.required} error={props.error}>
      <div className="flex gap-4">
        {props.items.map((item) => (
          <Checkbox
            key={item}
            checked={props.selected.includes(item)}
            onChange={() => props.onToggle(item)}
          >
            <span className="capitalize">{item}</span>
          </Checkbox>
        ))}
      </div>
    </FormField>
  );
}

/** Choices for a select of named records. */
export function nameOptions(records: readonly { id: string; name: string }[]) {
  return records.map((record) => ({ value: record.id, label: record.name }));
}
