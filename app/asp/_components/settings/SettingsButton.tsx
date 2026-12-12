'use client';

import { Settings as SettingsIcon } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Modal } from '@/asp/_components/ui/Modal';
import type { SettingName, SettingScope, Settings } from '@/asp/_lib/settings/definitions';
import { SettingsFields } from './SettingsFields';

interface SettingsButtonProps {
  title: string;
  scope: SettingScope | SettingScope[];
  settings: Settings & { invalidSettings: SettingName[] };
  /** Anything else this tab lets the owner change. */
  children?: ReactNode;
}

export function SettingsButton({ title, scope, settings, children }: SettingsButtonProps) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-2 rounded-md border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
      >
        <SettingsIcon size={16} />
        Settings
      </button>
      {open && (
        <Modal title={`${title} settings`} onClose={() => setOpen(false)}>
          <div className="space-y-4">
            <SettingsFields scope={scope} settings={settings} onClose={() => setOpen(false)} />
            {children}
          </div>
        </Modal>
      )}
    </>
  );
}
