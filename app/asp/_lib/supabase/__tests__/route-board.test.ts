import type { PGlite } from '@electric-sql/pglite';
import {
  ALL,
  addTrip,
  changes,
  createPlan,
  HELPER,
  kid,
  list,
  OTHER_SCHOOL,
  SMALL_CAR,
  save,
  seat,
  seats,
  seed,
  setStaff,
  stopId,
  trip,
  trips,
  WEEK_1,
} from './helpers/routeBoard';
import { ids, queryOne } from './helpers/testDatabase';

jest.setTimeout(60_000);

describe('the route board', () => {
  let db: PGlite;
  beforeEach(async () => {
    db = await seed();
    await createPlan(db, WEEK_1);
  });
  afterEach(() => db.close());

  describe('trips', () => {
    it('starts with one per vehicle, in order', async () => {
      expect(await trips(db, WEEK_1)).toEqual(['Van', 'Car']);
    });

    it('allows three in one van with two drivers', async () => {
      const first = await trip(db, WEEK_1);
      const second = await addTrip(db, WEEK_1, ids.vehicle);
      const third = await addTrip(db, WEEK_1, ids.vehicle);
      await setStaff(db, first, 'driver', ids.driver);
      await setStaff(db, second, 'helper', HELPER);
      await setStaff(db, third, 'driver', ids.driver);
      await db.query("SELECT public.asp_set_trip_label($1, ' 2nd Group ')", [second]);
      expect(await trips(db, WEEK_1)).toEqual([
        'Van, Driver One',
        'Car',
        'Van, 2nd Group, Helper One',
        'Van, Driver One',
      ]);
    });

    it('follows staff set by the previous version of the app', async () => {
      await db.exec(`INSERT INTO asp_staff_availability(staff_id, date) VALUES ('${ids.driver}', '${WEEK_1}');
        SELECT public.asp_upsert_staff_assignment_for_vehicle_date('${ids.driver}', '${WEEK_1}', '${ids.vehicle}', 'driver')`);
      const driver = `SELECT COALESCE(driver_staff_id::text, '-') AS text FROM asp_routes ORDER BY run_number`;
      expect(await list(db, driver)).toEqual([ids.driver, '-']);
      await db.exec(
        `SELECT public.asp_remove_staff_assignment_for_vehicle_date_role('${WEEK_1}', '${ids.vehicle}', 'driver')`
      );
      expect(await list(db, driver)).toEqual(['-', '-']);

      // A trip that gets that vehicle later picks the driver up too.
      await db.exec(
        `SELECT public.asp_upsert_staff_assignment_for_vehicle_date('${ids.driver}', '${WEEK_1}', '${SMALL_CAR}', 'driver')`
      );
      expect(await list(db, driver)).toEqual(['-', ids.driver]);
      const other = await addTrip(db, WEEK_1, SMALL_CAR);
      const sql = `SELECT driver_staff_id || ' ' || driver_name_snapshot AS text
        FROM asp_routes WHERE id = '${other}'`;
      expect(await list(db, sql)).toEqual([`${ids.driver} Driver One`]);

      // Never in place of someone chosen by hand. (One vehicle a day each, so the car loses them.)
      const van = await trip(db, WEEK_1);
      await db.exec(`UPDATE asp_staff SET capabilities = '{driver,helper}' WHERE id = '${HELPER}'`);
      await setStaff(db, van, 'driver', HELPER);
      await db.exec(
        `SELECT public.asp_upsert_staff_assignment_for_vehicle_date('${ids.driver}', '${WEEK_1}', '${ids.vehicle}', 'driver')`
      );
      expect(await list(db, driver)).toEqual([HELPER, '-', '-']);
      const names = `SELECT COALESCE(driver_name_snapshot, '-') AS text FROM asp_routes ORDER BY run_number`;
      expect(await list(db, names)).toEqual(['Helper One', '-', '-']);
      await db.exec(
        `SELECT public.asp_remove_staff_assignment_for_vehicle_date_role('${WEEK_1}', '${ids.vehicle}', 'driver')`
      );
      expect(await list(db, names)).toEqual(['Helper One', '-', '-']);
    });

    it('refuses a driver who is not working', async () => {
      const route = await trip(db, WEEK_1);
      await db.exec(`UPDATE asp_staff SET standing_days = '{Tue}' WHERE id = '${ids.driver}'`);
      await expect(setStaff(db, route, 'driver', ids.driver)).rejects.toThrow('not working');
      await db.exec(`INSERT INTO asp_staff_availability(staff_id, date, is_available)
        VALUES ('${ids.driver}', '${WEEK_1}', true)`);
      await setStaff(db, route, 'driver', ids.driver);
      await setStaff(db, route, 'driver', null);
      expect(await trips(db, WEEK_1)).toEqual(['Van', 'Car']);
    });
  });

  describe('capacity', () => {
    it('refuses a child more than the vehicle seats', async () => {
      const car = await trip(db, WEEK_1, SMALL_CAR);
      await seat(db, car, 1);
      await seat(db, car, 2);
      await expect(seat(db, car, 3)).rejects.toThrow('No free seats');
      await expect(seat(db, car, 3, 3)).rejects.toThrow('Car has only 2 seats');
      expect(await seats(db, WEEK_1)).toEqual(['Car 1: Kid 1', 'Car 2: Kid 2']);
    });

    it('refuses the same from outside the app', async () => {
      await seat(db, await trip(db, WEEK_1, SMALL_CAR), 1);
      await expect(db.exec('UPDATE asp_route_stops SET seat_number = 9')).rejects.toThrow('only 2');
      const noVehicle = db.exec('UPDATE asp_routes SET vehicle_id = NULL');
      await expect(noVehicle).rejects.toThrow('Choose a vehicle');
    });

    it('seats as many of a school as fit', async () => {
      const car = await trip(db, WEEK_1, SMALL_CAR);
      await seat(db, car, 1, 2);
      await db.query('SELECT public.asp_assign_route_school_group($1, $2)', [car, OTHER_SCHOOL]);
      expect(await seats(db, WEEK_1)).toEqual(['Car 1: Kid 3', 'Car 2: Kid 1']);
      const again = db.query('SELECT public.asp_assign_route_school_group($1, $2)', [
        car,
        OTHER_SCHOOL,
      ]);
      await expect(again).rejects.toThrow('No free seats');
    });

    it('needs a vehicle', async () => {
      const sql = `SELECT (public.asp_create_route_lane(id)).id FROM asp_route_plans`;
      const { id } = await queryOne<{ id: string }>(db, sql);
      await expect(seat(db, id, 1)).rejects.toThrow('Choose a vehicle');
    });

    it('keeps who fits when the vehicle gets smaller, and names the rest', async () => {
      const van = await trip(db, WEEK_1);
      await seat(db, van, 1, 4);
      await seat(db, van, 2, 2);
      await seat(db, van, 3, 3);
      await db.query('SELECT public.asp_set_route_vehicle($1, $2)', [van, SMALL_CAR]);
      expect(await seats(db, WEEK_1)).toEqual(['Car 1: Kid 3', 'Car 2: Kid 2']);
      const named = ['unseated: Kid 1, No seat after the vehicle changed'];
      expect(await changes(db, WEEK_1)).toEqual(named);

      await seat(db, await trip(db, WEEK_1, SMALL_CAR, 2), 1);
      expect(await changes(db, WEEK_1)).toEqual([]);
    });

    it('refuses fewer seats on a vehicle while a child sits there', async () => {
      await seat(db, await trip(db, WEEK_1), 1, 4);
      const shrink = () => db.exec(`UPDATE asp_vehicles SET kids_seats = 3 WHERE name = 'Van'`);
      await expect(shrink()).rejects.toThrow(
        'On January 5, Van has a child in a seat above number 3'
      );
      await db.query('SELECT public.asp_remove_route_stop($1)', [await stopId(db, WEEK_1, 1)]);
      await shrink();
    });

    it('still swaps seats in a full vehicle', async () => {
      const car = await trip(db, WEEK_1, SMALL_CAR);
      await seat(db, car, 1);
      await seat(db, car, 2);
      const stop = await stopId(db, WEEK_1, 1);
      await db.query('SELECT public.asp_reposition_route_stop_seat($1, 2)', [stop]);
      expect(await seats(db, WEEK_1)).toEqual(['Car 1: Kid 2', 'Car 2: Kid 1']);
    });
  });

  describe('deleting a child', () => {
    it('removes them, leaving their seats empty', async () => {
      const van = await trip(db, WEEK_1);
      for (const number of [1, 2, 3]) {
        await seat(db, van, number);
      }
      const present = `SELECT present_count AS count FROM asp_route_plans WHERE plan_date = '${WEEK_1}'`;
      const before = (await queryOne<{ count: number }>(db, present)).count;
      await db.query(
        `INSERT INTO asp_plan_changes(plan_id, kind, subject_id, subject_name, detail)
         SELECT id, 'time', $1, 'Kid 1', 'later' FROM asp_route_plans WHERE plan_date = $2`,
        [kid(1), WEEK_1]
      );
      await db.query('SELECT public.asp_delete_student($1)', [kid(1)]);
      expect((await queryOne<{ count: number }>(db, present)).count).toBe(before - 1);
      expect(await changes(db, WEEK_1)).toEqual([]);
      expect(await seats(db, WEEK_1)).toEqual(['Van 2: Kid 2', 'Van 3: Kid 3']);
      const left = await queryOne<{ count: number }>(
        db,
        `SELECT count(*)::int AS count FROM asp_students WHERE id = '${kid(1)}'`
      );
      expect(left.count).toBe(0);
    });
  });

  describe('stop order and responsible person', () => {
    async function order(number: number, text: string, wholeSchool = false) {
      const stop = await stopId(db, WEEK_1, number);
      await db.query('SELECT public.asp_set_stop_order($1, $2, $3)', [stop, text, wholeSchool]);
    }

    beforeEach(async () => {
      const van = await trip(db, WEEK_1);
      for (const number of [1, 2, 3, 4]) {
        await seat(db, van, number);
      }
    });

    it('arranges seats by number, then words, then blank', async () => {
      await order(1, '10');
      await order(2, '2nd route');
      await order(4, '2');
      expect(await seats(db, WEEK_1)).toEqual([
        'Van 1: Kid 4',
        'Van 2: Kid 1',
        'Van 3: Kid 2',
        'Van 4: Kid 3',
      ]);
    });

    it('is shared by a school', async () => {
      await order(3, '1', true);
      await order(1, '2', true);
      expect(await seats(db, WEEK_1)).toEqual([
        'Van 1: Kid 3',
        'Van 2: Kid 4',
        'Van 3: Kid 1',
        'Van 4: Kid 2',
      ]);
    });

    it('drives when responsible for seat 1, and the next one helps, unless chosen', async () => {
      const responsible = async (number: number, staff: string, wholeSchool: boolean) => {
        const stop = await stopId(db, WEEK_1, number);
        await db.query('SELECT public.asp_set_responsible($1, $2, $3)', [stop, staff, wholeSchool]);
      };
      await responsible(1, HELPER, true);
      const names = `SELECT COALESCE(responsible_staff_name_snapshot, '-') AS text
        FROM asp_route_stops ORDER BY seat_number`;
      expect(await list(db, names)).toEqual(['Helper One', 'Helper One', '-', '-']);
      expect(await trips(db, WEEK_1)).toEqual(['Van, Helper One', 'Car']);

      // Seat 1 now has someone else: they drive, and the one after them helps.
      await responsible(1, ids.driver, false);
      expect(await trips(db, WEEK_1)).toEqual(['Van, Driver One, Helper One', 'Car']);

      // A schoolmate who already has someone keeps them.
      await responsible(2, ids.driver, true);
      expect(await list(db, names)).toEqual(['Driver One', 'Driver One', '-', '-']);
      await responsible(2, HELPER, true);
      expect(await list(db, names)).toEqual(['Driver One', 'Helper One', '-', '-']);
    });

    it('keeps driver and helper in step with the seats, until someone is chosen by hand', async () => {
      const van = await trip(db, WEEK_1);
      const responsible = async (number: number, staff: string) => {
        const stop = await stopId(db, WEEK_1, number);
        await db.query('SELECT public.asp_set_responsible($1, $2, false)', [stop, staff]);
      };
      const remove = async (number: number) => {
        await db.query('SELECT public.asp_remove_route_stop($1)', [
          await stopId(db, WEEK_1, number),
        ]);
      };
      await responsible(1, ids.driver);
      await responsible(3, HELPER);
      expect(await trips(db, WEEK_1)).toEqual(['Van, Driver One, Helper One', 'Car']);

      // The driver's seat empties: nobody left can drive, and the helper still helps.
      await remove(1);
      expect(await trips(db, WEEK_1)).toEqual(['Van, Helper One', 'Car']);
      await remove(3);
      expect(await trips(db, WEEK_1)).toEqual(['Van', 'Car']);

      // Chosen by hand: stays through seat changes, until set back to automatic.
      await setStaff(db, van, 'helper', ids.driver);
      await responsible(2, HELPER);
      expect(await trips(db, WEEK_1)).toEqual(['Van, Driver One', 'Car']);
      await setStaff(db, van, 'helper', null);
      expect(await trips(db, WEEK_1)).toEqual(['Van, Helper One', 'Car']);
    });

    it('lets a driver help, but never lets a helper drive', async () => {
      const van = await trip(db, WEEK_1);
      await expect(setStaff(db, van, 'driver', HELPER)).rejects.toThrow('Only a driver can drive');
      await setStaff(db, van, 'helper', ids.driver);
      expect(await trips(db, WEEK_1)).toEqual(['Van, Driver One', 'Car']);
      // Responsible for seat 1, a helper still does not take the wheel.
      const stop = await stopId(db, WEEK_1, 1);
      await db.query('SELECT public.asp_set_responsible($1, $2, false)', [stop, HELPER]);
      await setStaff(db, van, 'helper', null);
      expect(await trips(db, WEEK_1)).toEqual(['Van, Helper One', 'Car']);
      const driverId = `SELECT COALESCE(driver_staff_id::text, '-') AS text FROM asp_routes
        WHERE id = '${van}'`;
      expect(await list(db, driverId)).toEqual(['-']);
    });

    it('takes the helper from the seats after the driver first', async () => {
      const responsible = async (number: number, staff: string) => {
        const stop = await stopId(db, WEEK_1, number);
        await db.query('SELECT public.asp_set_responsible($1, $2, false)', [stop, staff]);
      };
      await db.exec(`INSERT INTO asp_staff(id, name, capabilities)
        VALUES ('50000000-0000-4000-8000-000000000003', 'Staff Three', '{driver,helper}')`);
      const van = await trip(db, WEEK_1);
      await setStaff(db, van, 'driver', '50000000-0000-4000-8000-000000000003');
      await responsible(1, ids.driver);
      await responsible(3, '50000000-0000-4000-8000-000000000003');
      await responsible(4, HELPER);
      expect(await trips(db, WEEK_1)).toEqual(['Van, Staff Three, Helper One', 'Car']);
    });
  });

  describe('changes during the day', () => {
    beforeEach(async () => seat(db, await trip(db, WEEK_1), 1));

    it('names a child who was unseated, and no longer once they are back', async () => {
      await save(db, WEEK_1, { ...ALL, 1: 'D' });
      expect(await seats(db, WEEK_1)).toEqual([]);
      expect(await changes(db, WEEK_1)).toEqual(['removed: Kid 1, Drop-off only']);
      const status = `SELECT DISTINCT status AS text FROM asp_routes`;
      expect(await list(db, status)).toEqual(['draft']);

      await save(db, WEEK_1, ALL);
      expect(await changes(db, WEEK_1)).toEqual([]);
    });

    it('names a new pickup time once', async () => {
      await save(db, WEEK_1, ALL, '14:30');
      await save(db, WEEK_1, ALL, '14:30');
      expect(await changes(db, WEEK_1)).toEqual(['time: Kid 1, 3:00 PM to 2:30 PM']);
    });

    it('never names a past day', async () => {
      await db.exec(`UPDATE asp_route_plans SET plan_date = '2020-01-06';
        UPDATE asp_routes SET date = '2020-01-06'`);
      await save(db, '2020-01-06', { 1: 'A' });
      expect(await changes(db, '2020-01-06')).toEqual([]);
    });
  });
});
