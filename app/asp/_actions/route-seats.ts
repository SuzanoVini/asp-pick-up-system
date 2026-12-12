'use server';

import { editRoute } from '@/asp/_lib/routes/edit-route';
import {
  type AssignSchoolGroupInput,
  type AssignStudentInput,
  assignSchoolGroupSchema,
  assignStudentSchema,
  type MoveStudentStopInput,
  moveStudentStopSchema,
  type RemoveStudentStopInput,
  type RepositionRouteStopSeatInput,
  removeStudentStopSchema,
  repositionRouteStopSeatSchema,
  type SetResponsibleInput,
  type SetStopOrderInput,
  setResponsibleSchema,
  setStopOrderSchema,
} from '@/asp/_lib/schemas/route-management-schemas';
import * as stopsDb from '@/asp/_lib/supabase/route-stops';

export async function assignStudent(input: AssignStudentInput) {
  return editRoute(assignStudentSchema, input, async (supabase, seat) => {
    await stopsDb.assignRouteStudent(supabase, { ...seat, responsibleStaffId: null });
    return [seat.routeId];
  });
}

/** Seats as many of a school's children as fit. The rest stay on the list to seat. */
export async function assignSchoolGroup(input: AssignSchoolGroupInput) {
  return editRoute(assignSchoolGroupSchema, input, async (supabase, { routeId, schoolId }) => {
    await stopsDb.assignRouteSchoolGroup(supabase, routeId, schoolId);
    return [routeId];
  });
}

export async function removeStudentStop(input: RemoveStudentStopInput) {
  return editRoute(removeStudentStopSchema, input, async (supabase, { stopId }) => {
    const stop = await stopsDb.getStopById(supabase, stopId);
    await stopsDb.removeRouteStop(supabase, stopId);
    return [stop.route_id];
  });
}

export async function moveStudentStop(input: MoveStudentStopInput) {
  return editRoute(moveStudentStopSchema, input, async (supabase, values) => {
    const { stopId, targetRouteId, seatNumber } = values;
    const stop = await stopsDb.getStopById(supabase, stopId);
    await stopsDb.moveRouteStop(supabase, stopId, targetRouteId, seatNumber);
    return [stop.route_id, targetRouteId];
  });
}

export async function changeSeat(input: RepositionRouteStopSeatInput) {
  return editRoute(repositionRouteStopSeatSchema, input, async (supabase, values) => {
    await stopsDb.repositionRouteStopSeat(supabase, values.stopId, values.seatNumber);
    return [];
  });
}

export async function setStopOrder(input: SetStopOrderInput) {
  return editRoute(setStopOrderSchema, input, async (supabase, values) => {
    const { stopId, order, wholeSchool } = values;
    const stop = await stopsDb.getStopById(supabase, stopId);
    await stopsDb.setStopOrder(supabase, stopId, order, wholeSchool);
    return [stop.route_id];
  });
}

export async function setResponsible(input: SetResponsibleInput) {
  return editRoute(setResponsibleSchema, input, async (supabase, values) => {
    const { stopId, staffId, wholeSchool } = values;
    await stopsDb.setResponsible(supabase, stopId, staffId, wholeSchool);
    return [];
  });
}
