'use server';

import { editRoute } from '@/asp/_lib/routes/edit-route';
import {
  type AddTripInput,
  addTripSchema,
  type RemoveTripInput,
  removeTripSchema,
  type SetTripLabelInput,
  type SetTripNotesInput,
  type SetTripStaffInput,
  type SetTripVehicleInput,
  setTripLabelSchema,
  setTripNotesSchema,
  setTripStaffSchema,
  setTripVehicleSchema,
} from '@/asp/_lib/schemas/route-management-schemas';
import * as routesDb from '@/asp/_lib/supabase/routes';

export async function addTrip(input: AddTripInput) {
  return editRoute(addTripSchema, input, async (supabase, { planId, vehicleId }) => {
    const trip = await routesDb.createRouteLane(supabase, planId);
    if (vehicleId) {
      await routesDb.setRouteVehicle(supabase, trip.id, vehicleId);
    }
    return [];
  });
}

export async function removeTrip(input: RemoveTripInput) {
  return editRoute(removeTripSchema, input, async (supabase, { routeId, confirmed }) => {
    await routesDb.deleteRouteLane(supabase, routeId, confirmed);
    return [];
  });
}

export async function setTripVehicle(input: SetTripVehicleInput) {
  return editRoute(setTripVehicleSchema, input, async (supabase, { routeId, vehicleId }) => {
    await routesDb.setRouteVehicle(supabase, routeId, vehicleId);
    return [routeId];
  });
}

export async function setTripStaff(input: SetTripStaffInput) {
  return editRoute(setTripStaffSchema, input, async (supabase, { routeId, role, staffId }) => {
    await routesDb.setTripStaff(supabase, routeId, role, staffId);
    return [];
  });
}

export async function setTripNotes(input: SetTripNotesInput) {
  return editRoute(setTripNotesSchema, input, async (supabase, { routeId, notes }) => {
    await routesDb.setTripNotes(supabase, routeId, notes);
    return [];
  });
}

export async function setTripLabel(input: SetTripLabelInput) {
  return editRoute(setTripLabelSchema, input, async (supabase, { routeId, label }) => {
    await routesDb.setTripLabel(supabase, routeId, label);
    return [];
  });
}
