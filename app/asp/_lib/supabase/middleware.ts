import { createServerClient } from '@supabase/ssr';
import { type NextRequest, NextResponse } from 'next/server';
import type { Db } from './db';
import { getSupabaseConfig } from './env';
import { getUserRole } from './profiles';
import type { Database } from './types';

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });
  let config: ReturnType<typeof getSupabaseConfig>;
  try {
    config = getSupabaseConfig();
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.startsWith('Missing required environment variable:')
    ) {
      return NextResponse.json({ error: 'Server configuration error' }, { status: 500 });
    }
    throw error;
  }

  const supabase = createServerClient<Database>(config.url, config.anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        supabaseResponse = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          supabaseResponse.cookies.set(name, value, options);
        }
      },
    },
  });

  // Verified locally with the project's public signing key; it still refreshes an expired session.
  const { data } = await supabase.auth.getClaims();

  const { pathname } = request.nextUrl;
  const allowedPath = await pathFor(supabase, data?.claims.sub, pathname);
  if (allowedPath !== pathname) {
    const url = request.nextUrl.clone();
    url.pathname = allowedPath;
    const redirect = NextResponse.redirect(url);
    // Keep a session refreshed by this request, or the next one is signed out.
    for (const cookie of supabaseResponse.cookies.getAll()) {
      redirect.cookies.set(cookie);
    }
    return redirect;
  }

  return supabaseResponse;
}

/** Where this person belongs: owners anywhere, others only on the no-access page. */
async function pathFor(supabase: Db, userId: string | undefined, pathname: string) {
  if (!userId) {
    return '/login';
  }
  // A failed lookup counts as no access.
  const role = await getUserRole(supabase, userId).catch(() => null);
  if (role !== 'owner') {
    return '/no-access';
  }
  return pathname === '/login' || pathname === '/no-access' ? '/asp' : pathname;
}
