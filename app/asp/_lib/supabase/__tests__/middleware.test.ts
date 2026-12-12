import { NextRequest } from 'next/server';

const getClaims = jest.fn();
const maybeSingle = jest.fn();
jest.mock('@supabase/ssr', () => ({
  createServerClient: () => ({
    auth: { getClaims },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle }) }) }),
  }),
}));

import { updateSession } from '../middleware';

describe('supabase auth middleware', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.test';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test-key';
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  test('returns a configuration error response when Supabase env vars are missing', async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    const response = await updateSession(new NextRequest('https://example.test/'));

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({
      error: 'Server configuration error',
    });
  });

  const owner = { data: { role: 'owner' }, error: null };
  const staff = { data: { role: 'staff' }, error: null };
  const noProfile = { data: null, error: null };
  const failed = { data: null, error: new Error('Database unavailable') };

  test.each([
    ['an owner', owner, '/asp/students', null],
    ['an owner', owner, '/login', '/asp'],
    ['staff', staff, '/asp', '/no-access'],
    ['staff', staff, '/asp/students', '/no-access'],
    ['staff', staff, '/login', '/no-access'],
    ['staff', staff, '/no-access', null],
    ['a user without a profile', noProfile, '/asp/students', '/no-access'],
    ['a user whose role cannot be read', failed, '/asp/students', '/no-access'],
    ['a signed-out visitor', null, '/asp/students', '/login'],
    ['a signed-out visitor', null, '/no-access', '/login'],
    ['a signed-out visitor', null, '/login', null],
  ])('%s opening a page (%#)', async (_label, profile, path, redirect) => {
    getClaims.mockResolvedValue({ data: profile ? { claims: { sub: 'user-1' } } : null });
    maybeSingle.mockResolvedValue(profile);

    const response = await updateSession(new NextRequest(`https://example.test${path}`));

    const location = response.headers.get('location');
    expect(location && new URL(location).pathname).toBe(redirect);
  });
});
