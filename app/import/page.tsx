import { ImportView } from './page/ImportView';
import { requireOwnerPage } from './page/require-owner';

export default async function ImportPage() {
  await requireOwnerPage();
  if (process.env.SHEET_IMPORT !== 'on') {
    return (
      <div className="mx-auto max-w-2xl text-sm text-gray-600">
        <h1 className="mb-2 text-2xl font-bold text-gray-900">Import from the sheet</h1>
        Importing is turned off until the move to the gym's database, so that real families' details
        never go into the demo.
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="mb-2 text-2xl font-bold text-gray-900">Import from the sheet</h1>
      <p className="mb-6 text-sm text-gray-600">
        Copy the rows from the sheet and paste them here. Check first: nothing is saved until you
        import.
      </p>
      <ImportView />
    </div>
  );
}
