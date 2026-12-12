import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  makeRoute,
  makeStaff,
  makeStop,
  makeStudent,
  makeVehicle,
} from '@/asp/_lib/routes/__tests__/helpers/fixtures';
import { buildRouteManagementView } from '@/asp/_lib/routes/management';
import type { ManagedRouteRow, PlanChange } from '@/asp/_lib/routes/management-types';
import { PlanChanges } from '../PlanChanges';
import { RouteManagementBoard } from '../RouteManagementBoard';

jest.mock('@/asp/_actions/route-plan', () => ({}));
jest.mock('@/asp/_actions/route-seats', () => ({}));
jest.mock('@/asp/_actions/route-trips', () => ({}));
jest.mock('../RouteExportButton', () => ({ ExportButton: () => null }));

const staff = [
  makeStaff(),
  makeStaff({ id: 'staff-2', name: 'Helper One', capabilities: ['helper'] }),
  makeStaff({ id: 'staff-3', name: 'Away One', isWorking: false }),
];

function render(route: Partial<ManagedRouteRow> = {}) {
  const vehicles = [makeVehicle()];
  const view = buildRouteManagementView({
    date: '2026-10-05',
    plan: { status: 'draft' },
    routes: [makeRoute(route)],
    stops: route.vehicle_id === null ? [] : [makeStop({ stop_order: '2nd route' })],
    students: [
      makeStudent(),
      makeStudent({ student_id: 'student-2', student_name_snapshot: 'Student Two' }),
    ],
    vehicles,
    staff,
    tripLabels: '',
  });
  return renderToStaticMarkup(
    createElement(RouteManagementBoard, {
      planId: 'plan-1',
      ...view,
      trips: view.trips.map((trip) => ({ ...trip, exported: null })),
      vehicles,
      staff,
    })
  );
}

/** A list's options, with its chosen one in brackets. */
function optionsOf(html: string, label: string) {
  const select = new RegExp(`aria-label="${label}".*?</select>`).exec(html)?.[0] ?? '';
  return [...select.matchAll(/<option([^>]*)>([^<]*)/g)].map(([, attributes = '', text]) =>
    attributes.includes('selected') ? `[${text}]` : text
  );
}

describe('RouteManagementBoard', () => {
  it('shows every seat, then the helper and driver', () => {
    const html = render();
    const rows = [...html.matchAll(/data-seat-(?:number|kind)="(\w+)"/g)].map((match) => match[1]);
    expect(rows).toEqual(['1', '2', '3', 'helper', 'driver']);
    expect(html).toContain('2:30 PM');
    expect(html).toContain('value="2nd route"');
    expect(html).toContain('Student Two - School One');
  });

  it('shows the saved vehicle and staff, and offers whoever works', () => {
    const html = render({ driver_staff_id: 'staff-3' });
    expect(optionsOf(html, 'Vehicle')).toEqual(['Choose a vehicle', '[Van One]']);
    expect(optionsOf(html, 'driver')).toEqual([
      'Automatic',
      'Driver One',
      'Helper One (not a driver)',
      '[Away One (not working)]',
    ]);
    expect(html).toContain('(auto)');
    expect(optionsOf(html, 'Responsible for Student One')).toEqual([
      '[-]',
      'Driver One',
      'Helper One',
    ]);
  });

  it('asks for a vehicle first', () => {
    const html = render({ vehicle_id: null });
    expect(html).toContain('Choose a vehicle to see its seats');
    expect(html).not.toContain('data-seat-number');
  });

  it('cannot edit a finished trip', () => {
    const html = render({ status: 'completed' });
    expect(html).toContain('Student One');
    expect(html).not.toContain('Remove');
    expect(html).not.toContain('<select');
  });
});

describe('PlanChanges', () => {
  function changes(toSeat: string[], routableCount: number, list: PlanChange[] = []) {
    const props = { toSeat, routableCount, changes: list };
    return renderToStaticMarkup(createElement(PlanChanges, props)).replace(/<[^>]+>/g, '|');
  }

  it('says whether everyone is seated', () => {
    expect(changes([], 3)).toContain('All kids are on the route');
    expect(changes(['Student Two'], 3)).toContain('1 to seat: Student Two');
    expect(changes([], 0)).toContain('No pickups today');
  });

  it('names what changed', () => {
    const change: PlanChange = {
      id: 'change-1',
      plan_id: 'plan-1',
      kind: 'removed',
      subject_id: 'student-1',
      subject_name: 'Student One',
      detail: 'Absent',
      created_at: '',
    };
    expect(changes([], 3, [change])).toContain('1 removed: Student One (Absent)');
  });
});
