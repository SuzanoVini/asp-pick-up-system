'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { signIn } from '@/lib/supabase/auth';

const appName = process.env.NEXT_PUBLIC_APP_NAME || 'ASP Manager';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    const signInError = await signIn(email, password);

    if (signInError) {
      setError(signInError);
      setLoading(false);
      return;
    }

    router.push('/');
    router.refresh();
  };

  const field = (
    id: 'email' | 'password',
    label: string,
    value: string,
    set: (v: string) => void
  ) => (
    <div>
      <label htmlFor={id} className="form-label">
        {label}
      </label>
      <input
        id={id}
        type={id}
        value={value}
        onChange={(event) => set(event.target.value)}
        required
        autoComplete={id === 'email' ? 'email' : 'current-password'}
        className="form-input"
      />
    </div>
  );

  return (
    <div className="flex min-h-[70vh] items-center justify-center px-4">
      <div className="card w-full max-w-sm p-8">
        <p className="mb-6 text-center text-2xl font-extrabold tracking-tight text-[var(--accent)]">
          {appName}
        </p>
        <h2 className="mb-6 text-center text-lg">Sign in</h2>
        {error && (
          <div
            role="alert"
            className="mb-4 rounded-md border border-[var(--accent-100)] bg-[var(--accent-50)] px-4 py-3 text-sm text-[var(--accent-ink)]"
          >
            {error}
          </div>
        )}
        <form onSubmit={(event) => void handleSubmit(event)} className="flex flex-col gap-4">
          {field('email', 'Email', email, setEmail)}
          {field('password', 'Password', password, setPassword)}
          <button type="submit" disabled={loading} className="btn btn-primary w-full">
            {loading ? 'Signing in...' : 'Sign in'}
          </button>
        </form>
      </div>
    </div>
  );
}
