/** What the database says to the owner about a refused save, or null when it isn't meant for them. */
export function ownerMessage(error: unknown): string | null {
  const { code, message } = (error ?? {}) as { code?: string; message?: string };
  if (code === 'P0001') {
    return message ?? null;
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
