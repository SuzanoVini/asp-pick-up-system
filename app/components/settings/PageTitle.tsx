import type { ReactNode } from 'react';
import type { SettingScope } from '@/lib/settings/definitions';
import { loadSettings } from '@/lib/settings/load';
import { SettingsButton } from './SettingsButton';

interface PageTitleProps {
  title: string;
  scope: SettingScope | SettingScope[];
  /** Extra controls in the settings window. */
  children?: ReactNode;
}

/** A page's title, with the settings button for that tab. */
export async function PageTitle({ title, scope, children }: PageTitleProps) {
  const settings = await loadSettings();
  return (
    <div className="mb-6 flex items-center justify-between gap-3">
      <h1 className="text-2xl font-bold">{title}</h1>
      <SettingsButton title={title} scope={scope} settings={settings}>
        {children}
      </SettingsButton>
    </div>
  );
}
