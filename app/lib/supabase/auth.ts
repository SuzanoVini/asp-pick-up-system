import { createClient } from './client';

/** Signs in and returns the error message, or null on success. */
export async function signIn(email: string, password: string): Promise<string | null> {
  const { error } = await createClient().auth.signInWithPassword({ email, password });
  return error?.message ?? null;
}

export async function signOut(): Promise<void> {
  await createClient().auth.signOut();
}
