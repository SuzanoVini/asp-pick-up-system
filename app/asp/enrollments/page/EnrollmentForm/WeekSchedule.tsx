import { FormField } from '@/asp/_components/ui/FormField';
import type { FieldBinding } from '@/asp/_hooks/useRecordForm';
import { WEEKDAYS } from '@/asp/_lib/utils/weekdays';

export interface WeekScheduleValue {
  contract_days: string[];
  drop_off_days: string[];
}

interface WeekScheduleProps {
  value: WeekScheduleValue;
  onChange: (value: WeekScheduleValue) => void;
  error: FieldBinding['error'];
}

type DayPlan = 'N' | 'P' | 'D';

function planFor(value: WeekScheduleValue, day: string): DayPlan {
  if (!value.contract_days.includes(day)) {
    return 'N';
  }
  return value.drop_off_days.includes(day) ? 'D' : 'P';
}

/** The child's normal week: one choice per day, as on the sheet. */
export function WeekSchedule({ value, onChange, error }: WeekScheduleProps) {
  function change(day: string, plan: DayPlan) {
    const plans = WEEKDAYS.map((item) => ({
      day: item,
      plan: item === day ? plan : planFor(value, item),
    }));
    onChange({
      contract_days: plans.filter((item) => item.plan !== 'N').map((item) => item.day),
      drop_off_days: plans.filter((item) => item.plan === 'D').map((item) => item.day),
    });
  }

  return (
    <FormField label="Normal week" required error={error}>
      <div className="flex flex-wrap gap-3">
        {WEEKDAYS.map((day) => (
          <label key={day} className="text-xs text-gray-600">
            {day}
            <select
              value={planFor(value, day)}
              onChange={(event) => change(day, event.target.value as DayPlan)}
              className="block rounded-md border border-gray-300 px-2 py-1 text-sm"
            >
              <option value="N">Not coming</option>
              <option value="P">Picked up</option>
              <option value="D">Drop-off only</option>
            </select>
          </label>
        ))}
      </div>
    </FormField>
  );
}

/** Such as "Mon, Tue, Wed (drop-off only)". */
export function describeWeek({ contract_days, drop_off_days }: WeekScheduleValue): string {
  return contract_days
    .map((day) => (drop_off_days.includes(day) ? `${day} (drop-off only)` : day))
    .join(', ');
}
