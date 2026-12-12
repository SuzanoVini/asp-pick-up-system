/** Shown at once while a page loads, so a click on the menu answers straight away. */
export default function Loading() {
  return (
    <div role="status" aria-label="Loading" className="animate-pulse space-y-4">
      <div className="h-8 w-56 rounded-md bg-[var(--hover)]" />
      <div className="card h-40" />
      <div className="card h-64" />
    </div>
  );
}
