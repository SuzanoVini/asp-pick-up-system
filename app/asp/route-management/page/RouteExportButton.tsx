'use client';

import { useState, useTransition } from 'react';
import { type ExportResult, exportTrips } from '@/asp/_actions/route-export';
import { downloadFiles, shareOnWhatsApp } from './deliver-files';

interface ExportButtonProps {
  planId: string;
  /** One trip, or every trip with children. */
  routeId?: string;
  label: string;
  /** Shares to WhatsApp with each driver tagged, instead of downloading. */
  whatsApp?: boolean;
}

/** Exports, or shows what stops it and asks for a reason to go ahead anyway. */
export function ExportButton({ planId, routeId, label, whatsApp = false }: ExportButtonProps) {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<ExportResult>({});
  const [reason, setReason] = useState('');
  // Ready to send: sharing has to start from a tap of its own, after the export is done.
  const [toShare, setToShare] = useState<ExportResult['files']>();

  function run(overrideReason: string | null) {
    startTransition(async () => {
      const exported = await exportTrips({
        planId,
        routeIds: routeId ? [routeId] : null,
        overrideReason,
      });
      setResult(exported);
      if (exported.files) {
        setReason('');
        if (whatsApp) {
          setToShare(exported.files);
        } else {
          void downloadFiles(exported.files);
        }
      }
    });
  }

  return (
    <div className="space-y-1 text-xs">
      <button
        type="button"
        disabled={pending}
        onClick={() => run(null)}
        className="rounded-md bg-[var(--color-primary)] px-3 py-1.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-60"
      >
        {pending ? 'Exporting…' : label}
      </button>
      {toShare && (
        <button
          type="button"
          onClick={() => {
            void shareOnWhatsApp(toShare);
            setToShare(undefined);
          }}
          className="rounded-md border border-green-600 bg-green-50 px-3 py-1.5 text-sm font-medium text-green-800"
        >
          Send {toShare.length} PDF{toShare.length === 1 ? '' : 's'} to WhatsApp
        </button>
      )}
      {result.error && <p className="text-red-700">{result.error}</p>}
      {result.blockers && (
        <div role="alert" className="max-w-sm rounded border border-red-200 bg-red-50 p-2">
          <p className="font-semibold text-red-800">Not exported:</p>
          <ul className="list-disc pl-4 text-red-700">
            {result.blockers.map((blocker) => (
              <li key={blocker}>{blocker}</li>
            ))}
          </ul>
          <label className="mt-2 block text-gray-700">
            To export anyway, say why. This is saved.
            <input
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              className="mt-1 block w-full rounded border border-gray-300 px-2 py-1"
            />
          </label>
          <button
            type="button"
            disabled={pending || !reason.trim()}
            onClick={() => run(reason.trim())}
            className="mt-2 rounded border border-red-300 px-2 py-1 font-medium text-red-800 disabled:opacity-50"
          >
            Export anyway
          </button>
        </div>
      )}
    </div>
  );
}
