/** The gym app's spinner, shown at once while a page loads. */
export default function Loading() {
  return (
    <div
      role="status"
      aria-label="Loading"
      className="flex min-h-[60vh] items-center justify-center"
    >
      <div className="flex flex-col items-center space-y-4">
        <div className="h-12 w-12 animate-spin rounded-full border-b-2 border-red-600" />
        <p className="text-sm text-gray-600">Loading...</p>
      </div>
    </div>
  );
}
