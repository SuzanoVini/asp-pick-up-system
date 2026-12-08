'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { saveRouteOriginAction } from '@/actions/settings';
import { SettingsFields } from '@/components/settings/SettingsFields';
import { RecordForm } from '@/components/ui/RecordForm';
import { TextField } from '@/components/ui/RecordForm/fields';
import { useRecordForm } from '@/hooks/useRecordForm';
import type { SettingName, Settings } from '@/lib/settings/definitions';

interface SettingsFormProps {
  settings: Settings & { invalidSettings: SettingName[]; routeOriginAddress: string | null };
}

export function SettingsForm({ settings }: SettingsFormProps) {
  const router = useRouter();
  const [saved, setSaved] = useState(false);

  function finish() {
    setSaved(true);
    router.refresh();
  }

  const origin = useRecordForm({
    initial: { address: settings.routeOriginAddress ?? '' },
    onClose: finish,
    save: async ({ address }) => {
      const { error } = await saveRouteOriginAction(address);
      return error ? { error: { address: [error] } } : {};
    },
  });

  return (
    <div className="space-y-6">
      {saved && (
        <p role="status" className="text-sm font-medium text-green-600">
          Settings saved
        </p>
      )}
      <SettingsFields scope="app" settings={settings} onClose={finish} />
      <RecordForm
        title="Gym address"
        submitLabel="Save"
        saving={origin.saving}
        onSubmit={origin.handleSubmit}
        onCancel={() => origin.set('address', settings.routeOriginAddress ?? '')}
      >
        <TextField label="Where routes start" {...origin.field('address')} />
      </RecordForm>
    </div>
  );
}
