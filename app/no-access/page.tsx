import { SignOutButton } from './page/SignOutButton';

export default function NoAccessPage() {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <h1 className="mb-2 text-2xl font-bold">No access</h1>
      <p className="mb-6 text-gray-600">
        Only owners can use the pickup app. Routes are sent to staff as PDFs.
      </p>
      <SignOutButton />
    </div>
  );
}
