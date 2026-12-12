'use client';

import { useRouter } from 'next/navigation';
import { resetSettingAction, saveSettingsAction } from '@/asp/_actions/settings';
import { RecordForm } from '@/asp/_components/ui/RecordForm';
import { useRecordForm } from '@/asp/_hooks/useRecordForm';
import {
  type SettingInput,
  type SettingName,
  type SettingScope,
  type Settings,
  settingsIn,
} from '@/asp/_lib/settings/definitions';
import { SettingField } from './SettingsFields/SettingField';

interface SettingsFieldsProps {
  scope: SettingScope | SettingScope[];
  settings: Settings & { invalidSettings: SettingName[] };
  onClose: () => void;
}

/** What a default looks like to a person. */
function describeDefault(input: SettingInput, fallback: unknown): string {
  switch (input.type) {
    case 'select':
      return input.options.find((option) => option.value === fallback)?.label ?? '';
    case 'checkboxes':
      return 'all';
    case 'names':
      return 'the original names';
    default:
      return String(fallback);
  }
}

function isSame(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b) || String(a) === String(b);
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
          <SettingField
            label={label}
            input={input}
            value={form.values[name]}
            onChange={(value) => form.set(name, value)}
            error={form.errors[name]}
          />
          {settings.invalidSettings.includes(name) && (
            <p role="alert" className="-mt-3 mb-3 text-xs text-amber-700">
              The saved value isn't valid, so the default is being used. Save to fix it.
            </p>
          )}
          <p className="-mt-3 text-xs text-gray-500">
            {help} Default: {describeDefault(input, fallback)}.{' '}
            {!isSame(form.values[name], fallback) && (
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
