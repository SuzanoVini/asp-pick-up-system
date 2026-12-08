import type { Db } from '@/lib/supabase/db';

export const planId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
export const routeId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
export const targetRouteId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
export const stopId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
export const studentId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
export const schoolId = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
export const vehicleId = '11111111-1111-4111-8111-111111111111';
export const staffId = '22222222-2222-4222-8222-222222222222';
export const date = '2026-07-06';
export const client = {} as Db;
export const editableRoute = {
  id: routeId,
  plan_id: planId,
  date,
  status: 'draft',
  vehicle_id: vehicleId,
  asp_route_plans: { id: planId, status: 'draft' },
};
export const routableStudent = {
  student_id: studentId,
  plan_id: planId,
  school_id: schoolId,
  attendance_status: 'P',
  drop_off_only: false,
};
