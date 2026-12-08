import { loadSettings } from '@/lib/settings/load';
import { SettingsForm } from './page/SettingsForm';

export default async function SettingsPage() {
  const settings = await loadSettings();

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="mb-2 text-2xl font-bold text-gray-900">Settings</h1>
      <p className="mb-6 text-sm text-gray-600">
        These apply to the whole app. Each tab has its own Settings button for the rest.
      </p>
      <SettingsForm settings={settings} />
    </div>
  );
}
