import { buildFileName, buildRouteDocument, fingerprint } from '@/asp/_lib/routes/route-document';
import type { Seat } from '@/asp/_lib/routes/seat-template';
import { SETTINGS } from '@/asp/_lib/settings/definitions';
import { bodyRow, COLOURS, renderRoutePdf } from '../route-pdf';

const child: NonNullable<Seat['occupant']> = {
  stopId: 'stop-1',
  studentId: 'student-1',
  name: 'Student One',
  schoolName: 'School One',
  schoolAddress: '1 School Way',
  needsBooster: true,
  stopOrder: '1',
  responsibleId: 'staff-1',
  responsibleName: 'Helper One',
  dismissalTime: '14:00:00',
  notComing: null,
};

const trip = {
  date: '2026-12-07',
  vehicle: 'Van One',
  plate: 'TEST-1',
  isWalking: false,
  label: '2nd Group',
  tripCount: 2,
  driverName: 'Driver One',
  helperName: null,
  boosterSeats: 2,
  seats: [
    { seatNumber: 1, occupant: null },
    { seatNumber: 2, occupant: child },
  ],
};

const settings = {
  exportTitle: SETTINGS.exportTitle.fallback,
  exportFileName: SETTINGS.exportFileName.fallback,
  exportColumns: SETTINGS.exportColumns.fallback,
  exportEmptySeats: SETTINGS.exportEmptySeats.fallback,
  paperSize: SETTINGS.paperSize.fallback,
  plainTime: '15:00',
};

describe('the route PDF', () => {
  it('lays out a trip as on the sheet', () => {
    const document = buildRouteDocument(trip, settings);
    expect(document.title).toBe('2nd Group MONDAY 2026-12-07');
    expect(document.vehicleRow).toEqual([
      'Boosters required: 1',
      'Van One',
      'TEST-1',
      'Boosters in vehicle: 2',
    ]);
    expect(document.rows).toEqual([
      ['1', '', '', '', '', '', '', ''],
      ['2', 'Yes', 'Student One', 'School One', '1', 'Helper One', '2:00 PM', '1 School Way'],
      ['HELPER', '', '', '', '', '', '', ''],
      ['DRIVER', '', 'Driver One', '', '', '', '', ''],
    ]);
  });

  it('follows the column and empty seat settings', () => {
    const chosen = {
      ...settings,
      exportColumns: ['Child', 'Seat'] as const,
      exportEmptySeats: 'no' as const,
    };
    const document = buildRouteDocument(trip, {
      ...chosen,
      exportColumns: [...chosen.exportColumns],
    });
    expect(document.header).toEqual(['Child', 'Seat']);
    expect(document.rows).toEqual([
      ['Student One', '2'],
      ['HELPER', ''],
      ['DRIVER', 'Driver One'],
    ]);
  });

  it('shows no plate or boosters for a walk', () => {
    const walk = buildRouteDocument({ ...trip, isWalking: true, vehicle: 'Walking' }, settings);
    expect(walk.vehicleRow).toEqual(['Walking']);
  });

  it('names the file as the sheet does, with the trip only when there are several', () => {
    expect(buildFileName(trip, settings.exportFileName)).toBe(
      'Route (Driver One) - Van One - 2026-12-07 - MONDAY - 2nd Group.pdf'
    );
    const only = { ...trip, tripCount: 1, driverName: null };
    expect(buildFileName(only, settings.exportFileName)).toBe(
      'Route (Unknown) - Van One - 2026-12-07 - MONDAY.pdf'
    );
  });

  it('recognizes the same content whatever its version', () => {
    const document = buildRouteDocument(trip, settings);
    expect(fingerprint({ ...document, version: 3 })).toBe(fingerprint(document));
    const moved = buildRouteDocument({ ...trip, driverName: 'Driver Two' }, settings);
    expect(fingerprint(moved)).not.toBe(fingerprint(document));
  });

  it('colours rows as on the sheet', () => {
    const document = buildRouteDocument(trip, settings);
    const [, child] = document.rows.map((cells) => bodyRow(document, cells, []));
    expect(child?.fills).toEqual([
      COLOURS.heading,
      null,
      null,
      null,
      null,
      null,
      COLOURS.unusualTime,
      null,
    ]);
    expect(child?.boosterColumn).toBe(1);
    const older = { ...document, plainTime: '' };
    expect(bodyRow(older, document.rows[1] ?? [], []).fills[6]).toBeNull();
  });

  it('keeps the notes typed for the trip', () => {
    expect(buildRouteDocument({ ...trip, notes: 'Gate B today' }, settings).notes).toBe(
      'Gate B today'
    );
  });

  it('prints a child who should not be on the route, whatever the columns', () => {
    const away = {
      ...trip,
      notes: 'Gate B today',
      seats: [{ seatNumber: 2, occupant: { ...child, notComing: 'Absent' } }],
    };
    const document = buildRouteDocument(away, settings);
    expect(document.notes).toBe(
      'NOT ON THIS TRIP, do not pick up: Student One (Absent)\nGate B today'
    );
    expect(document.rows[0]).toContain('Student One - NOT ON THIS TRIP (Absent)');
    // Without a Child column the notes still say it.
    const seatOnly = buildRouteDocument(away, { ...settings, exportColumns: ['Seat'] });
    expect(seatOnly.notes).toContain('NOT ON THIS TRIP');
  });

  it('renders a PDF', async () => {
    const pdf = await renderRoutePdf({ ...buildRouteDocument(trip, settings), version: 2 });
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  });
});
