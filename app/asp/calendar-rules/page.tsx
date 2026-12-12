import { PageTitle } from '@/asp/_components/settings/PageTitle';
import { loadSettings } from '@/asp/_lib/settings/load';
import { addDays, todayInTimeZone } from '@/asp/_lib/utils/dates';
import { loadCalendarRules } from './page/page-data';
import { RuleList } from './page/RuleList';

export default async function CalendarRulesPage() {
  const [data, settings] = await Promise.all([loadCalendarRules(), loadSettings()]);

  return (
    <div>
      <PageTitle title="Calendar Rules" scope="rules" />
      <RuleList
        {...data}
        offeredTypes={settings.ruleTypesOffered}
        typeNames={settings.ruleTypeNames}
        endedBefore={addDays(todayInTimeZone(settings.timezone), -settings.expiredRulesShownFor)}
      />
    </div>
  );
}
