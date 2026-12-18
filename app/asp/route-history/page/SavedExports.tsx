'use client';

import { useState, useTransition } from 'react';
import { downloadExport } from '@/asp/_actions/route-export';
import { formatInTimeZone } from '@/asp/_lib/utils/dates';
import { downloadFiles } from '@/asp/route-management/page/deliver-files';
import { ExportButton } from '@/asp/route-management/page/RouteExportButton';
import type { HistoryRoute } from './page-data';

/** Every version exported, each downloadable exactly as it was printed. */
export function SavedExports({ route, stops, exports, timeZone }: HistoryRoute) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState('');
  if (exports.length === 0) {
    // Never exported: export it now, through the same checks as the route board.
    return route.plan_id && stops.length > 0 ? (
      <ExportButton planId={route.plan_id} routeId={route.id} label="Export PDF" />
    ) : null;
  }
  const download = (id: string) =>
    startTransition(async () => {
      const result = await downloadExport(id);
      setError(result.error ?? '');
      if (result.files) {
        void downloadFiles(result.files);
      }
    });

  return (
    <ul className="mt-2 space-y-1 text-xs text-gray-600">
      {exports.map((saved) => (
        <li key={saved.id} className="flex items-center gap-2">
          <span>
            Version {saved.version}, {formatInTimeZone(saved.created_at, timeZone, false)}
          </span>
          <button
            type="button"
            disabled={pending}
            onClick={() => download(saved.id)}
            className="rounded border border-gray-300 px-2 py-0.5 hover:bg-gray-50"
          >
            Download
          </button>
        </li>
      ))}
      {error && <li className="text-red-700">{error}</li>}
    </ul>
  );
}
