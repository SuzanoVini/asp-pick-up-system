import type { ReactNode } from 'react';
import type { SettingScope } from '@/asp/_lib/settings/definitions';
import { loadSettings } from '@/asp/_lib/settings/load';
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
      <h1 className="page-title">{title}</h1>
      <SettingsButton title={title} scope={scope} settings={settings}>
        {children}
      </SettingsButton>
    </div>
  );
}
