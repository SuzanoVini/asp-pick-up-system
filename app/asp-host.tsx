import { Header } from '@/asp/_components/layout/Header';
import { Sidebar } from '@/asp/_components/layout/Sidebar';

/**
 * How this app hosts the pick-up section (`app/asp/`). The gym app has its own version of this
 * file; everything under `app/asp/` is shared unchanged.
 */

/** Where a signed-in person who isn't an owner is sent. */
export const nonOwnerHref = '/no-access';

/** The bar across the top, then the navy sidebar beside the page. */
export function AspFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-screen flex-col overflow-hidden">
      <Header />
      <div className="flex flex-1 overflow-hidden">
        <Sidebar />
        <main className="flex-1 overflow-y-auto px-4 py-6 md:px-8 lg:px-10">{children}</main>
      </div>
    </div>
  );
}
