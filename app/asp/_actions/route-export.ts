'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { explain } from '@/asp/_lib/routes/edit-route';
import { type BoardTrip, loadBoard } from '@/asp/_lib/routes/load-board';
import { openPlan } from '@/asp/_lib/routes/open-plan';
import { buildFileName, buildRouteDocument, fingerprint } from '@/asp/_lib/routes/route-document';
import { getAuthorizedUser, requireOwner } from '@/asp/_lib/security/authorization';
import { renderRoutePdf } from '@/asp/_lib/services/pdf/route-pdf';
import type { Settings } from '@/asp/_lib/settings/definitions';
import { loadSettings } from '@/asp/_lib/settings/load';
import type { Db } from '@/asp/_lib/supabase/db';
import { getExport, saveExport } from '@/asp/_lib/supabase/route-exports';
import { getPlanById } from '@/asp/_lib/supabase/route-plans';
import { createClient } from '@/asp/_lib/supabase/server';

const exportSchema = z.object({
  planId: z.guid(),
  /** Only these trips, or every trip with children. */
  routeIds: z.array(z.guid()).nullable(),
  /** Needed when a safety check fails. Saved with the export. */
  overrideReason: z.string().trim().max(500).nullable(),
});

export interface ExportFile {
  filename: string;
  base64: string;
  /** The trip, and its driver tagged by first name, for the message the files are shared with. */
  caption?: string;
}

export interface ExportResult {
  error?: string;
  /** What stops the export, unless a reason is given. */
  blockers?: string[];
  files?: ExportFile[];
}

async function ownerClient() {
  const supabase = await createClient();
  requireOwner(await getAuthorizedUser(supabase));
  return supabase;
}

/** Gives a second file with the same name a number, so no PDF replaces another. */
function uniqueName(name: string, taken: Set<string>): string {
  let unique = name;
  for (let copy = 2; taken.has(unique); copy += 1) {
    unique = name.replace(/\.pdf$/, ` (${copy}).pdf`);
  }
  taken.add(unique);
  return unique;
}

/** Like "Van One (1st Group): @Alex". */
function captionFor(trip: BoardTrip): string {
  const firstName = trip.driverName?.trim().split(/\s+/)[0];
  return firstName ? `${trip.vehicleName}: @${firstName}` : trip.vehicleName;
}

/** What the database compares before saving, so that it saves only what was checked. */
function whatWasChecked(trip: BoardTrip) {
  const seats = [...trip.stops].sort((a, b) => a.seatNumber - b.seatNumber);
  return {
    driver: trip.driverId,
    helper: trip.helperId,
    vehicle: trip.vehicleId || null,
    label: trip.typedLabel,
    notes: trip.notes,
    seats: seats.map((stop) =>
      [
        stop.studentId,
        stop.seatNumber,
        stop.stopOrder ?? '',
        stop.responsibleStaffId ?? '',
        stop.dismissalTimeSnapshot ?? '',
        stop.needsBooster,
        stop.studentNameSnapshot,
        stop.schoolNameSnapshot,
        stop.schoolAddressSnapshot ?? '',
        stop.responsibleStaffNameSnapshot ?? '',
      ].join(':')
    ),
  };
}

/** Saves each trip's export and renders its PDF. */
async function printTrips(
  supabase: Db,
  trips: BoardTrip[],
  { settings, reason }: { settings: Settings; reason: string | null }
) {
  const taken = new Set<string>();
  const files: ExportFile[] = [];
  for (const trip of trips) {
    const document = buildRouteDocument(trip, settings);
    const saved = await saveExport(supabase, trip.id, {
      document,
      fingerprint: fingerprint(document),
      filename: uniqueName(buildFileName(trip, settings.exportFileName), taken),
      reason,
      checked: whatWasChecked(trip),
    });
    const pdf = await renderRoutePdf(saved.document);
    files.push({
      filename: saved.filename,
      base64: pdf.toString('base64'),
      caption: captionFor(trip),
    });
  }
  return files;
}

/**
 * Brings the day up to date, checks it, and exports each trip with children as its own PDF.
 * A trip that has not changed since its last export keeps its version.
 */
export async function exportTrips(input: z.infer<typeof exportSchema>): Promise<ExportResult> {
  const supabase = await ownerClient();
  const { planId, routeIds, overrideReason } = exportSchema.parse(input);
  try {
    const plan = await getPlanById(supabase, planId);
    await openPlan(supabase, plan.plan_date);
    const settings = await loadSettings();
    const { view } = await loadBoard(supabase, plan, settings);
    const blockers = view.readiness.checks.filter(
      (check) => !check.passed && check.severity === 'blocker'
    );
    if (blockers.length > 0 && !overrideReason) {
      return { blockers: blockers.map((check) => check.message) };
    }
    const trips = view.trips.filter(
      (trip) => trip.stops.length > 0 && (!routeIds || routeIds.includes(trip.id))
    );
    if (trips.length === 0) {
      return { error: 'No pickups to export.' };
    }
    const reason = blockers.length > 0 ? overrideReason : null;
    const files = await printTrips(supabase, trips, { settings, reason });
    revalidatePath('/asp', 'layout');
    return { files };
  } catch (error) {
    return { error: explain(error) };
  }
}

/** A past export, printed again exactly as it was. */
export async function downloadExport(exportId: string): Promise<ExportResult> {
  const supabase = await ownerClient();
  try {
    const saved = await getExport(supabase, z.guid().parse(exportId));
    const pdf = await renderRoutePdf(saved.document);
    return { files: [{ filename: saved.filename, base64: pdf.toString('base64') }] };
  } catch (error) {
    return { error: explain(error) };
  }
}
