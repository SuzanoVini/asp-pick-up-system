import type { PGlite } from '@electric-sql/pglite';
import {
  ALL,
  addTrip,
  changes,
  createPlan,
  HELPER,
  SMALL_CAR,
  seat,
  seats,
  seed,
  setStaff,
  trip,
  trips,
  WEEK_1,
  WEEK_2,
  WEEK_3,
} from './helpers/routeBoard';
import { ids } from './helpers/testDatabase';

jest.setTimeout(60_000);

describe('carrying over a route', () => {
  let db: PGlite;
  beforeEach(async () => {
    db = await seed();
    await createPlan(db, WEEK_1);
  });
  afterEach(() => db.close());

  describe('the next week', () => {
    beforeEach(async () => {
      const van = await trip(db, WEEK_1);
      await seat(db, van, 1, 1);
      await seat(db, van, 2, 3);
      await seat(db, await trip(db, WEEK_1, SMALL_CAR), 3);
      await setStaff(db, van, 'driver', ids.driver);
      await setStaff(db, van, 'helper', HELPER);
      await db.query("SELECT public.asp_set_trip_label($1, 'Early')", [van]);
    });

    it('starts as last week, without who is not coming', async () => {
      await createPlan(db, WEEK_2, { 1: 'P', 2: 'A', 3: 'P', 4: 'P' });
      expect(await trips(db, WEEK_2)).toEqual(['Van, Early, Driver One, Helper One', 'Car']);
      expect(await seats(db, WEEK_2)).toEqual(['Van 1: Kid 1', 'Car 1: Kid 3']);
      expect(await changes(db, WEEK_2)).toEqual(['removed: Kid 2, Absent']);
    });

    it('returns a child to the seat they had two weeks ago', async () => {
      await createPlan(db, WEEK_2, { ...ALL, 2: 'A' });
      await createPlan(db, WEEK_3);
      expect(await seats(db, WEEK_3)).toEqual(['Van 1: Kid 1', 'Van 3: Kid 2', 'Car 1: Kid 3']);
    });

    it('leaves that child to seat when someone else has the seat', async () => {
      await createPlan(db, WEEK_2, { ...ALL, 2: 'A' });
      await seat(db, await trip(db, WEEK_2), 4, 3);
      await createPlan(db, WEEK_3);
      expect(await seats(db, WEEK_3)).toEqual(['Van 1: Kid 1', 'Van 3: Kid 4', 'Car 1: Kid 3']);
    });

    it('keeps everyone in place after a day off', async () => {
      await createPlan(db, WEEK_2, { 1: 'A', 2: 'A', 3: 'A', 4: 'A' });
      await createPlan(db, WEEK_3);
      expect(await seats(db, WEEK_3)).toEqual(['Van 1: Kid 1', 'Van 3: Kid 2', 'Car 1: Kid 3']);
    });

    it('seats children whose vehicle is out of use nowhere', async () => {
      await db.exec(`UPDATE asp_vehicles SET is_active = false WHERE id = '${SMALL_CAR}'`);
      await createPlan(db, WEEK_2);
      expect(await trips(db, WEEK_2)).toEqual(['Van, Early, Driver One, Helper One', 'none']);
      expect(await seats(db, WEEK_2)).toEqual(['Van 1: Kid 1', 'Van 3: Kid 2']);
      expect(await changes(db, WEEK_2)).toEqual(['vehicle: Car, Not in use, so its trip has none']);
    });

    it('leaves absent staff blank and names them', async () => {
      await db.exec(`UPDATE asp_staff SET standing_days = '{Fri}' WHERE id = '${HELPER}'`);
      await createPlan(db, WEEK_2);
      expect(await trips(db, WEEK_2)).toEqual(['Van, Early, Driver One', 'Car']);
      expect(await changes(db, WEEK_2)).toEqual(['staff: Helper One, Not working, so left blank']);
    });

    it('keeps second trips', async () => {
      await seat(db, await addTrip(db, WEEK_1, ids.vehicle), 4, 2);
      await createPlan(db, WEEK_2);
      expect(await seats(db, WEEK_2)).toEqual([
        'Van 1: Kid 1',
        'Van 3: Kid 2',
        'Car 1: Kid 3',
        'Van 2: Kid 4',
      ]);
    });

    it('starts empty when not copying', async () => {
      await db.exec(`UPDATE asp_vehicles SET is_automatic = false WHERE id = '${SMALL_CAR}';
        UPDATE asp_vehicles SET default_helper_id = '${HELPER}' WHERE id = '${ids.vehicle}'`);
      await createPlan(db, WEEK_2, ALL, false);
      expect(await trips(db, WEEK_2)).toEqual(['Van, Helper One']);
      expect(await seats(db, WEEK_2)).toEqual([]);
    });

    it('ignores other weekdays', async () => {
      await createPlan(db, '2099-01-13');
      expect(await seats(db, '2099-01-13')).toEqual([]);
    });

    it('is not started twice, on a weekend, or in the past', async () => {
      await createPlan(db, WEEK_1);
      expect(await seats(db, WEEK_1)).toHaveLength(3);
      await expect(createPlan(db, '2099-01-10')).rejects.toThrow('weekends');
      await expect(createPlan(db, '2020-01-06')).rejects.toThrow('over');
    });
  });
});

describe('opening a school year', () => {
  let db: PGlite;
  // The Mondays before, in the week chosen, and the first two of the new year.
  const [CHOSEN, LAST, FIRST, SECOND] = ['2099-05-11', '2099-06-22', '2099-09-07', '2099-09-14'];
  beforeEach(async () => {
    db = await seed();
    await db.exec(`
      UPDATE asp_enrollments SET end_date = '2099-06-30';
      UPDATE asp_school_years SET ends_on = '2099-06-30';
      INSERT INTO asp_school_years(starts_on, ends_on, base_week)
        VALUES ('2099-09-01', '2100-06-30', '2099-05-14');
      INSERT INTO asp_enrollments(student_id, start_date, end_date, contract_days, status)
        SELECT id, '2099-09-01', '2100-06-30', '{Mon}', 'active' FROM asp_students`);
    await createPlan(db, CHOSEN);
    await seat(db, await trip(db, CHOSEN), 1, 1);
    await seat(db, await trip(db, CHOSEN), 3, 2);
    await createPlan(db, LAST, { 1: 'P' });
    await db.exec(`DELETE FROM asp_route_stops WHERE route_id IN
      (SELECT id FROM asp_routes WHERE date = '${LAST}')`);
    await seat(db, await trip(db, LAST, SMALL_CAR), 1, 1);
  });
  afterEach(() => db.close());

  it('starts from the week chosen, then from its own sheets', async () => {
    await createPlan(db, FIRST);
    expect(await seats(db, FIRST)).toEqual(['Van 1: Kid 1', 'Van 2: Kid 3']);
    await seat(db, await trip(db, FIRST), 2, 4);
    await createPlan(db, SECOND);
    expect(await seats(db, SECOND)).toEqual(['Van 1: Kid 1', 'Van 2: Kid 3', 'Van 4: Kid 2']);
  });

  it("doesn't say a family that hasn't answered has left", async () => {
    await db.exec(`UPDATE asp_enrollments SET status = 'pending' WHERE start_date = '2099-09-01'
        AND student_id = (SELECT id FROM asp_students WHERE name = 'Kid 1');
      DELETE FROM asp_enrollments WHERE start_date = '2099-09-01'
        AND student_id = (SELECT id FROM asp_students WHERE name = 'Kid 3')`);
    await createPlan(db, FIRST, { 2: 'P' });
    expect(await changes(db, FIRST)).toEqual([
      'removed: Kid 1, No answer yet',
      'removed: Kid 3, No longer in the program',
    ]);
  });

  it('leaves a child who changed schools to seat', async () => {
    await db.exec(`UPDATE asp_enrollments SET school_id = '${ids.school}' WHERE student_id =
      (SELECT id FROM asp_students WHERE name = 'Kid 3') AND start_date = '2099-09-01'`);
    await createPlan(db, FIRST);
    expect(await seats(db, FIRST)).toEqual(['Van 1: Kid 1']);
  });

  it("uses each day's vans and seats", async () => {
    await db.exec(`UPDATE asp_vehicles SET seats_change_on = '2099-09-10', next_kids_seats = 1,
        next_booster_seats = 0 WHERE id = '${ids.vehicle}';
      UPDATE asp_vehicles SET in_use_until = '2099-09-10' WHERE id = '${SMALL_CAR}'`);
    await createPlan(db, FIRST);
    expect(await seats(db, FIRST)).toEqual(['Van 1: Kid 1', 'Van 2: Kid 3']);
    await createPlan(db, SECOND);
    expect(await seats(db, SECOND)).toEqual(['Van 1: Kid 1']);
    expect((await trips(db, SECOND)).filter((name) => name.startsWith('Car'))).toEqual([]);
    await expect(seat(db, await trip(db, SECOND), 2, 2)).rejects.toThrow('only 1 seats');
    // Nor can seats that are taken be planned away.
    await expect(
      db.exec(`UPDATE asp_vehicles SET seats_change_on = '2099-09-01' WHERE id = '${ids.vehicle}'`)
    ).rejects.toThrow('On September 7');
    await expect(
      db.exec(`UPDATE asp_vehicles SET in_use_until = '2099-09-10' WHERE id = '${ids.vehicle}'`)
    ).rejects.toThrow('has children on it');
  });
});
