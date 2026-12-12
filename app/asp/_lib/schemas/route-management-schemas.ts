import { z } from 'zod';

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

function isCalendarDate(value: string): boolean {
  const match = isoDateRegex.exec(value);
  if (!match) {
    return false;
  }
  const year = Number(value.slice(0, 4));
  if (year === 0) {
    return false;
  }
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  const parsed = new Date(0);
  parsed.setUTCHours(0, 0, 0, 0);
  parsed.setUTCFullYear(year, month - 1, day);
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

export const isoDateSchema = z
  .string()
  .regex(isoDateRegex, 'Date must be YYYY-MM-DD format')
  .refine(isCalendarDate, 'Date must be a valid calendar date');
export const uuidSchema = z.guid();
export const nullableUuidSchema = uuidSchema.nullable();

const seatNumber = z.number().int().positive();

export const startPlanSchema = z.object({ date: isoDateSchema });
export const dismissChangesSchema = z.object({ changeIds: z.array(uuidSchema) });

export const addTripSchema = z.object({ planId: uuidSchema, vehicleId: nullableUuidSchema });
export const removeTripSchema = z.object({ routeId: uuidSchema, confirmed: z.boolean() });
export const setTripVehicleSchema = z.object({
  routeId: uuidSchema,
  vehicleId: nullableUuidSchema,
});
export const setTripStaffSchema = z.object({
  routeId: uuidSchema,
  role: z.enum(['driver', 'helper']),
  staffId: nullableUuidSchema,
});
export const setTripLabelSchema = z.object({
  routeId: uuidSchema,
  label: z.string().trim().max(50),
});

export const assignStudentSchema = z.object({
  routeId: uuidSchema,
  studentId: uuidSchema,
  seatNumber,
});
export const assignSchoolGroupSchema = z.object({ routeId: uuidSchema, schoolId: uuidSchema });
export const removeStudentStopSchema = z.object({ stopId: uuidSchema });
export const moveStudentStopSchema = z.object({
  stopId: uuidSchema,
  targetRouteId: uuidSchema,
  seatNumber,
});
export const repositionRouteStopSeatSchema = z.object({ stopId: uuidSchema, seatNumber });
export const setStopOrderSchema = z.object({
  stopId: uuidSchema,
  order: z.string().trim().max(50),
  wholeSchool: z.boolean(),
});
export const setResponsibleSchema = z.object({
  stopId: uuidSchema,
  staffId: nullableUuidSchema,
  wholeSchool: z.boolean(),
});

export type StartPlanInput = z.infer<typeof startPlanSchema>;
export type DismissChangesInput = z.infer<typeof dismissChangesSchema>;
export type AddTripInput = z.infer<typeof addTripSchema>;
export type RemoveTripInput = z.infer<typeof removeTripSchema>;
export type SetTripVehicleInput = z.infer<typeof setTripVehicleSchema>;
export type SetTripStaffInput = z.infer<typeof setTripStaffSchema>;
export const setTripNotesSchema = z.object({
  routeId: uuidSchema,
  // One paragraph, so the notes always fit on the page.
  notes: z
    .string()
    .trim()
    .max(300)
    .transform((notes) => notes.replace(/\s+/g, ' ')),
});
export type SetTripNotesInput = z.infer<typeof setTripNotesSchema>;
export type SetTripLabelInput = z.infer<typeof setTripLabelSchema>;
export type AssignStudentInput = z.infer<typeof assignStudentSchema>;
export type AssignSchoolGroupInput = z.infer<typeof assignSchoolGroupSchema>;
export type RemoveStudentStopInput = z.infer<typeof removeStudentStopSchema>;
export type MoveStudentStopInput = z.infer<typeof moveStudentStopSchema>;
export type RepositionRouteStopSeatInput = z.infer<typeof repositionRouteStopSeatSchema>;
export type SetStopOrderInput = z.infer<typeof setStopOrderSchema>;
export type SetResponsibleInput = z.infer<typeof setResponsibleSchema>;
