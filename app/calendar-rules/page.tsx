import { loadCalendarRules } from './page/page-data';
import { RuleList } from './page/RuleList';

export default async function CalendarRulesPage() {
  const data = await loadCalendarRules();

  return (
    <div>
      <h1 className="mb-6 text-2xl font-bold">Calendar Rules</h1>
      <RuleList {...data} />
    </div>
  );
}
