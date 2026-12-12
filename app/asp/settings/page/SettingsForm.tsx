'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { saveRouteOriginAction } from '@/asp/_actions/settings';
import { SettingsFields } from '@/asp/_components/settings/SettingsFields';
import { RecordForm } from '@/asp/_components/ui/RecordForm';
import { TextField } from '@/asp/_components/ui/RecordForm/fields';
import { useRecordForm } from '@/asp/_hooks/useRecordForm';
import type { SettingName, Settings } from '@/asp/_lib/settings/definitions';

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
