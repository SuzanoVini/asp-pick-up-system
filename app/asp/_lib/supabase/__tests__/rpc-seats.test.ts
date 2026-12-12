import {
  date,
  expectSqlFailure,
  ids,
  seedThreeStudentRoute,
  studentThree,
} from './helpers/testDatabase';

jest.setTimeout(30_000);

describe('route seats in PostgreSQL', () => {
  it('keeps seat_number stable for remaining stops when a stop is removed', async () => {
    const { db } = await seedThreeStudentRoute();

    const beforeRemoval = await db.query<{ student_id: string; seat_number: number }>(`
			SELECT student_id, seat_number FROM asp_route_stops WHERE student_id = '${studentThree}'
		`);
    // Assert the concrete seat, not just "same as before": if setup silently
    // produced no stops, both sides would be undefined and the test would
    // pass vacuously.
    expect(beforeRemoval.rows[0]?.seat_number).toBe(3);

    await db.exec(`
			SELECT public.asp_remove_route_stop((SELECT id FROM asp_route_stops WHERE student_id = '${ids.student}'));
		`);

    const afterRemoval = await db.query<{
      student_id: string;
      seat_number: number;
      order_index: number;
    }>(`
			SELECT student_id, seat_number, order_index FROM asp_route_stops
			WHERE route_id = (SELECT id FROM asp_routes WHERE date = '${date}')
			ORDER BY seat_number
		`);
    // Seats are fixed slots: removing seat 1 leaves seats 2 and 3 in place.
    expect(afterRemoval.rows.map((row) => row.seat_number)).toEqual([2, 3]);
    // Pickup order is the half that still compacts.
    expect(afterRemoval.rows.map((row) => row.order_index)).toEqual([1, 2]);
    await db.close();
  });

  it('reorders pickup order without moving seat numbers', async () => {
    const { db, routeId, stopIds } = await seedThreeStudentRoute();
    const before = await db.query<{ id: string; seat_number: number }>(`
			SELECT id, seat_number FROM asp_route_stops WHERE route_id = '${routeId}' ORDER BY seat_number
		`);
    // Track seat per STOP, not the set of seat numbers. Reordering all N stops
    // permutes which stop holds which seat while the set stays {1..N}, so
    // comparing sorted seat arrays cannot detect the bug this test guards.
    const seatByStopIdBefore = new Map(before.rows.map((row) => [row.id, row.seat_number]));

    const reversedIds = [...stopIds].reverse();
    await db.exec(`
			SELECT public.asp_reorder_route_stops('${routeId}', ARRAY[${reversedIds.map((id) => `'${id}'`).join(',')}]::uuid[]);
		`);

    const after = await db.query<{ id: string; seat_number: number; order_index: number }>(`
			SELECT id, seat_number, order_index FROM asp_route_stops WHERE route_id = '${routeId}' ORDER BY seat_number
		`);
    for (const row of after.rows) {
      expect(row.seat_number).toBe(seatByStopIdBefore.get(row.id));
    }
    // ...while pickup order really did reverse: last stop is now first.
    const orderByStopIdAfter = new Map(after.rows.map((row) => [row.id, row.order_index]));
    expect(reversedIds.map((id) => orderByStopIdAfter.get(id))).toEqual([1, 2, 3]);
    await db.close();
  });

  it('assigns a student to a specific seat and bumps the prior occupant to unrouted when dragging from the unrouted panel', async () => {
    const studentFour = '30000000-0000-4000-8000-000000000004';
    // Student Four must be in the ONE snapshot call inside the helper —
    // asp_replace_route_plan_snapshot cannot be re-called once the lane exists.
    const { db, routeId } = await seedThreeStudentRoute([
      { id: studentFour, name: 'Student Four' },
    ]);

    const occupied = await db.query<{ seat_number: number }>(`
			SELECT seat_number FROM asp_route_stops WHERE route_id = '${routeId}' AND student_id = '${ids.student}'
		`);
    const targetSeat = occupied.rows[0]?.seat_number;

    await db.exec(
      `SELECT public.asp_assign_route_student('${routeId}', '${studentFour}', NULL, ${targetSeat});`
    );

    const stops = await db.query<{ student_id: string; seat_number: number }>(`
			SELECT student_id, seat_number FROM asp_route_stops WHERE route_id = '${routeId}'
		`);
    expect(stops.rows).toContainEqual({ student_id: studentFour, seat_number: targetSeat });
    expect(stops.rows.find((row) => row.student_id === ids.student)).toBeUndefined();

    // The bumped stop took its order_index with it; pickup order must stay
    // dense (1..N) rather than keeping a hole where the bumped stop was.
    const orders = await db.query<{ order_index: number }>(`
			SELECT order_index FROM asp_route_stops WHERE route_id = '${routeId}' ORDER BY order_index
		`);
    expect(orders.rows.map((row) => row.order_index)).toEqual([1, 2, 3]);
    await db.close();
  });

  it('assigns a student to a specific free seat without disturbing occupied seats', async () => {
    const studentFour = '30000000-0000-4000-8000-000000000004';
    const { db, routeId } = await seedThreeStudentRoute([
      { id: studentFour, name: 'Student Four' },
    ]);

    // Seats 1-3 are taken; drop into seat 5, leaving seat 4 deliberately empty.
    await db.exec(
      `SELECT public.asp_assign_route_student('${routeId}', '${studentFour}', NULL, 5);`
    );

    const stops = await db.query<{ student_id: string; seat_number: number }>(`
			SELECT student_id, seat_number FROM asp_route_stops WHERE route_id = '${routeId}' ORDER BY seat_number
		`);
    expect(stops.rows.map((row) => row.seat_number)).toEqual([1, 2, 3, 5]);
    expect(stops.rows.find((row) => row.student_id === studentFour)?.seat_number).toBe(5);
    await db.close();
  });

  it('rejects a non-positive seat number at the RPC boundary', async () => {
    const studentFour = '30000000-0000-4000-8000-000000000004';
    const { db, routeId } = await seedThreeStudentRoute([
      { id: studentFour, name: 'Student Four' },
    ]);

    await expectSqlFailure(
      db,
      `SELECT public.asp_assign_route_student('${routeId}', '${studentFour}', NULL, -1);`,
      'Seat number must be a positive integer'
    );
    await db.close();
  });

  it('swaps two stops across lanes when moving onto an occupied target seat', async () => {
    const studentFive = '30000000-0000-4000-8000-000000000005';
    // Student Five goes into the helper's single snapshot call — the snapshot
    // cannot be re-replaced once the first lane exists.
    const {
      db,
      planId,
      routeId: sourceRouteId,
      stopIds,
    } = await seedThreeStudentRoute([{ id: studentFive, name: 'Student Five' }]);

    // asp_create_route_lane RETURNS the asp_routes composite row — select its .id
    // field explicitly, or rows[0].id would be the whole serialized tuple.
    const created = await db.query<{ id: string }>(
      `SELECT (public.asp_create_route_lane('${planId}')).id AS id`
    );
    const targetRoute = created.rows[0]?.id;
    const vehicleTwo = '40000000-0000-4000-8000-000000000002';
    await db.exec(`
			INSERT INTO asp_vehicles(id, name, total_seats, kids_seats, booster_seats, license_plate)
			VALUES ('${vehicleTwo}', 'Van Two', 8, 6, 2, 'TEST-125');
			SELECT public.asp_set_route_vehicle('${targetRoute}', '${vehicleTwo}');
			SELECT public.asp_assign_route_student('${targetRoute}', '${studentFive}', NULL);
		`);

    const movingStopId = stopIds[0];
    const movingStopBefore = await db.query<{ seat_number: number }>(
      `SELECT seat_number FROM asp_route_stops WHERE id = '${movingStopId}'`
    );
    const sourceSeat = movingStopBefore.rows[0]?.seat_number;
    const targetOccupant = await db.query<{ id: string; seat_number: number }>(
      `SELECT id, seat_number FROM asp_route_stops WHERE route_id = '${targetRoute}' AND student_id = '${studentFive}'`
    );
    const targetSeat = targetOccupant.rows[0]?.seat_number;

    await db.exec(
      `SELECT public.asp_move_route_stop('${movingStopId}', '${targetRoute}', ${targetSeat});`
    );

    const moved = await db.query<{ route_id: string; seat_number: number }>(
      `SELECT route_id, seat_number FROM asp_route_stops WHERE id = '${movingStopId}'`
    );
    expect(moved.rows[0]).toEqual({ route_id: targetRoute, seat_number: targetSeat });
    const swapped = await db.query<{ route_id: string; seat_number: number }>(
      `SELECT route_id, seat_number FROM asp_route_stops WHERE id = '${targetOccupant.rows[0]?.id}'`
    );
    expect(swapped.rows[0]).toEqual({ route_id: sourceRouteId, seat_number: sourceSeat });
    await db.close();
  });

  it('moves a stop onto a specific free seat in another lane', async () => {
    const { db, planId, routeId: sourceRouteId, stopIds } = await seedThreeStudentRoute();

    const created = await db.query<{ id: string }>(
      `SELECT (public.asp_create_route_lane('${planId}')).id AS id`
    );
    const targetRoute = created.rows[0]?.id;
    const vehicleTwo = '40000000-0000-4000-8000-000000000002';
    await db.exec(`
			INSERT INTO asp_vehicles(id, name, total_seats, kids_seats, booster_seats, license_plate)
			VALUES ('${vehicleTwo}', 'Van Two', 8, 6, 2, 'TEST-125');
			SELECT public.asp_set_route_vehicle('${targetRoute}', '${vehicleTwo}');
		`);

    // Target lane is empty; drop into seat 4 specifically (not next-available 1).
    await db.exec(`SELECT public.asp_move_route_stop('${stopIds[0]}', '${targetRoute}', 4);`);

    const moved = await db.query<{ route_id: string; seat_number: number }>(
      `SELECT route_id, seat_number FROM asp_route_stops WHERE id = '${stopIds[0]}'`
    );
    expect(moved.rows[0]).toEqual({ route_id: targetRoute, seat_number: 4 });

    // Source lane keeps its remaining seats fixed, with pickup order compacted.
    const source = await db.query<{ seat_number: number; order_index: number }>(`
			SELECT seat_number, order_index FROM asp_route_stops WHERE route_id = '${sourceRouteId}' ORDER BY seat_number
		`);
    expect(source.rows.map((row) => row.seat_number)).toEqual([2, 3]);
    expect(source.rows.map((row) => row.order_index)).toEqual([1, 2]);
    await db.close();
  });

  it('swaps two stops within the same lane via asp_reposition_route_stop_seat', async () => {
    const { db, routeId, stopIds } = await seedThreeStudentRoute();
    const before = await db.query<{ id: string; seat_number: number; order_index: number }>(`
			SELECT id, seat_number, order_index FROM asp_route_stops WHERE route_id = '${routeId}' ORDER BY seat_number
		`);
    const orderBefore = new Map(before.rows.map((row) => [row.id, row.order_index]));

    // Move the seat-1 student into seat 2, which is occupied.
    await db.exec(`SELECT public.asp_reposition_route_stop_seat('${stopIds[0]}', 2);`);

    const after = await db.query<{ id: string; seat_number: number; order_index: number }>(`
			SELECT id, seat_number, order_index FROM asp_route_stops WHERE route_id = '${routeId}' ORDER BY seat_number
		`);
    const seatAfter = new Map(after.rows.map((row) => [row.id, row.seat_number]));
    expect(seatAfter.get(stopIds[0] ?? '')).toBe(2);
    expect(seatAfter.get(stopIds[1] ?? '')).toBe(1);
    expect(seatAfter.get(stopIds[2] ?? '')).toBe(3);
    // Seat and pickup order are independent: swapping seats must not reorder pickups.
    for (const row of after.rows) {
      expect(row.order_index).toBe(orderBefore.get(row.id));
    }
    await db.close();
  });

  it('repositions a stop onto a free seat in the same lane', async () => {
    const { db, routeId, stopIds } = await seedThreeStudentRoute();

    await db.exec(`SELECT public.asp_reposition_route_stop_seat('${stopIds[0]}', 6);`);

    const after = await db.query<{ id: string; seat_number: number }>(`
			SELECT id, seat_number FROM asp_route_stops WHERE route_id = '${routeId}' ORDER BY seat_number
		`);
    expect(after.rows.map((row) => row.seat_number)).toEqual([2, 3, 6]);
    expect(after.rows.find((row) => row.id === stopIds[0])?.seat_number).toBe(6);
    await db.close();
  });
});
