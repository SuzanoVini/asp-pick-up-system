/** What each rule against duplicates says, by its index. */
const ALREADY_THERE: Record<string, string> = {
  asp_guardians_once: 'That child already has a parent with that name.',
  asp_schools_once: 'There is already a school with that name.',
  asp_schools_name_key: 'There is already a school with that name.',
  asp_school_prospects_once: 'There is already a school with that name.',
  asp_vehicles_once: 'There is already a vehicle with that name.',
  asp_vehicles_plate_once: 'There is already a vehicle with that licence plate.',
  asp_vehicles_license_plate_key: 'There is already a vehicle with that licence plate.',
  asp_staff_once: 'There is already someone with that name. Add a last name to tell them apart.',
  asp_students_member_once: 'Another child is already linked to that gym member.',
  asp_calendar_rules_once: 'That rule is already there.',
};

/** What the database says to the owner about a refused save, or null when it isn't meant for them. */
export function ownerMessage(error: unknown): string | null {
  const { code, message } = (error ?? {}) as { code?: string; message?: string };
  if (code === 'P0001') {
    return message ?? null;
  }
  if (code === '23505') {
    const index = message?.match(/"(\w+)"/)?.[1] ?? '';
    return ALREADY_THERE[index] ?? 'That is already there.';
  }
  // Two periods of one child, or two school years.
  return code === '23P01' ? 'Those dates overlap one that is already there.' : null;
}

/** Refuses a save, with the reason for the owner. */
export const refusal = (message: string) => Object.assign(new Error(message), { code: 'P0001' });

export const YEAR_IS_OVER = 'That school year is over, so it can only be read';

/** Runs a save. A refusal comes back as the form's error; anything else is thrown. */
export async function refusable<T>(save: () => Promise<T>) {
  try {
    return { data: await save() };
  } catch (error) {
    const message = ownerMessage(error);
    if (message) {
      return { error: { _form: [message] } as Record<string, string[] | undefined> };
    }
    throw error;
  }
}
