import { loadSettings } from './page/page-data';
import { SettingsForm } from './page/SettingsForm';

export default async function SettingsPage() {
  const settings = await loadSettings();

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="mb-6 text-2xl font-bold text-gray-900">Settings</h1>
      <SettingsForm settings={settings} />
    </div>
  );
}
