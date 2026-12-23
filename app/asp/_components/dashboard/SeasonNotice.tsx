import Link from 'next/link';
import type { SeasonMessage } from './season';

/** What the coming school year needs. Nothing is shown when it needs nothing. */
export function SeasonNotice({ messages }: { messages: SeasonMessage[] }) {
  if (messages.length === 0) {
    return null;
  }
  return (
    <section className="card mb-6 space-y-2 p-4 text-sm" aria-label="Next school year">
      {messages.map(({ text, link }) => (
        <p key={text}>
          {text}{' '}
          <Link href={link.href} className="font-medium text-[var(--accent)] hover:underline">
            {link.label}
          </Link>
        </p>
      ))}
    </section>
  );
}
