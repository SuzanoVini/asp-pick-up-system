'use client';

import { useRouter } from 'next/navigation';
import { signOut } from '@/asp/_lib/supabase/auth';

export function SignOutButton() {
  const router = useRouter();

  async function handleClick() {
    await signOut();
    router.push('/login');
    router.refresh();
  }

  return (
    <button
      type="button"
      onClick={() => void handleClick()}
      className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium hover:bg-gray-50"
    >
      Sign out
    </button>
  );
}
