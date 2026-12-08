'use client';

import { useRouter } from 'next/navigation';
import { resetSettingAction, saveSettingsAction } from '@/actions/settings';
import { RecordForm } from '@/components/ui/RecordForm';
import { SelectField, TextField } from '@/components/ui/RecordForm/fields';
import { type FieldBinding, useRecordForm } from '@/hooks/useRecordForm';
import {
  type SettingInput,
  type SettingName,
  type SettingScope,
  type Settings,
  settingsIn,
} from '@/lib/settings/definitions';

interface SettingsFieldsProps {
  scope: SettingScope;
  settings: Settings;
  onClose: () => void;
}

interface SettingFieldProps {
  label: string;
  input: SettingInput;
  binding: FieldBinding;
}

function SettingField({ label, input, binding }: SettingFieldProps) {
  if (input.type === 'select') {
    return <SelectField label={label} options={input.options} {...binding} />;
  }
  return <TextField label={label} {...input} {...binding} />;
}

/** What a default looks like to a person: a select shows its label. */
function describeDefault(input: SettingInput, fallback: unknown): string {
  const value = String(fallback);
  return input.type === 'select'
    ? (input.options.find((option) => option.value === value)?.label ?? value)
    : value;
}

/** A form for one tab's settings. */
export function SettingsFields({ scope, settings, onClose }: SettingsFieldsProps) {
  const router = useRouter();
  const entries = settingsIn(scope);
  const form = useRecordForm<Record<string, unknown>>({
    initial: Object.fromEntries(entries.map(([name]) => [name, settings[name]])),
    onClose,
    save: async (values) => {
      const result = await saveSettingsAction(scope, values);
      router.refresh();
      return result;
    },
  });

  async function reset(name: SettingName, fallback: unknown) {
    await resetSettingAction(name);
    form.set(name, fallback);
    router.refresh();
  }

  return (
    <RecordForm
      title="Settings"
      submitLabel="Save"
      saving={form.saving}
      onSubmit={form.handleSubmit}
      onCancel={onClose}
    >
      {entries.map(([name, { label, help, input, fallback }]) => (
        <div key={name} className="mb-4">
          <SettingField label={label} input={input} binding={form.field(name)} />
          <p className="-mt-3 text-xs text-gray-500">
            {help} Default: {describeDefault(input, fallback)}.{' '}
            {String(form.values[name]) !== String(fallback) && (
              <button
                type="button"
                onClick={() => void reset(name, fallback)}
                className="underline hover:text-gray-700"
              >
                Reset to default
              </button>
            )}
          </p>
        </div>
      ))}
    </RecordForm>
  );
}
