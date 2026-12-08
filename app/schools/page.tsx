import { createClient } from '@/lib/supabase/server';
import { SchoolList } from './page/SchoolList';

export default async function SchoolsPage() {
  const supabase = await createClient();
  const { data: schools } = await supabase.from('asp_schools').select('*').order('name');

  return (
    <div>
      <h1 className="mb-6 text-2xl font-bold">Schools</h1>
      <SchoolList schools={schools ?? []} />
    </div>
  );
}
