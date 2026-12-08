import { PageTitle } from '@/components/settings/PageTitle';
import { loadSettings } from '@/lib/settings/load';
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
      />
    </div>
  );
}
