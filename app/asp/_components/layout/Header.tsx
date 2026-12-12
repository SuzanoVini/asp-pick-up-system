const appName = process.env.NEXT_PUBLIC_APP_NAME || 'ASP Manager';

/** The bar across the top, as in the gym app: the product's name as a wordmark on the ground. */
export function Header() {
  return (
    <header className="flex h-16 shrink-0 items-center border-b border-[var(--border)] bg-[var(--ground)] px-4 sm:px-6 lg:px-8">
      <span className="whitespace-nowrap pl-12 text-2xl font-extrabold tracking-tight text-[var(--accent)] lg:pl-0">
        {appName}
      </span>
    </header>
  );
}
