import { FormField } from '@/asp/_components/ui/FormField';
import { CheckboxList, SelectField, TextField } from '@/asp/_components/ui/RecordForm/fields';
import type { SettingInput } from '@/asp/_lib/settings/definitions';

interface SettingFieldProps {
  label: string;
  input: SettingInput;
  value: unknown;
  onChange: (value: unknown) => void;
  error: string[] | undefined;
}

interface NamesFieldProps {
  items: readonly string[];
  names: Record<string, string>;
  onChange: (names: Record<string, string>) => void;
}

/** A new name for each item. Empty keeps the original. */
function NamesField({ items, names, onChange }: NamesFieldProps) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {items.map((item) => (
        <label key={item} className="text-xs text-gray-600">
          {item}
          <input
            value={names[item] ?? ''}
            placeholder={item}
            onChange={(event) => onChange({ ...names, [item]: event.target.value })}
            className="block w-full rounded-md border border-gray-300 px-2 py-1 text-sm"
          />
        </label>
      ))}
    </div>
  );
}

export function SettingField({ label, input, value, onChange, error }: SettingFieldProps) {
  if (input.type === 'names') {
    return (
      <FormField label={label} error={error}>
        <NamesField
          items={input.items}
          names={value as Record<string, string>}
          onChange={onChange}
        />
      </FormField>
    );
  }
  if (input.type === 'checkboxes') {
    const selected = value as string[];
    const toggle = (item: string) =>
      onChange(input.items.filter((entry) => (entry === item) !== selected.includes(entry)));
    return (
      <CheckboxList
        label={label}
        items={input.items}
        selected={selected}
        onToggle={toggle}
        error={error}
      />
    );
  }
  const binding = { value: String(value ?? ''), onChange, error };
  return input.type === 'select' ? (
    <SelectField label={label} options={input.options} {...binding} />
  ) : (
    <TextField label={label} {...input} {...binding} />
  );
}
