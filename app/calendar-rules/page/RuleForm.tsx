'use client';

import { createCalendarRuleAction, updateCalendarRuleAction } from '@/actions/calendar-rules';
import { FormField } from '@/components/ui/FormField';
import { RecordForm } from '@/components/ui/RecordForm';
import {
  nameOptions,
  SelectField,
  TextAreaField,
  TextField,
} from '@/components/ui/RecordForm/fields';
import { initialValues, useRecordForm } from '@/hooks/useRecordForm';
import { WEEKDAYS } from '@/lib/utils/weekdays';
import type { CalendarRuleRecord } from '@/types/calendar-rule';
import {
  RULE_DEFAULTS,
  RULE_TYPES,
  ruleFields,
  targetTypeFor,
  toRulePayload,
} from './RuleForm/rule-values';

interface NamedRecord {
  id: string;
  name: string;
}

interface RuleFormProps {
  rule?: CalendarRuleRecord | undefined;
  schools: NamedRecord[];
  students: NamedRecord[];
  onClose: () => void;
}

interface DayButtonsProps {
  selected: string[];
  onToggle: (day: string) => void;
}

function DayButtons({ selected, onToggle }: DayButtonsProps) {
  return (
    <div className="flex gap-2">
      {WEEKDAYS.map((day) => (
        <button
          key={day}
          type="button"
          aria-pressed={selected.includes(day)}
          onClick={() => onToggle(day)}
          className={`rounded-md px-3 py-1.5 text-sm font-medium ${
            selected.includes(day)
              ? 'bg-[var(--color-primary)] text-white'
              : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
          }`}
        >
          {day}
        </button>
      ))}
    </div>
  );
}

export function RuleForm({ rule, schools, students, onClose }: RuleFormProps) {
  const form = useRecordForm({
    initial: initialValues(RULE_DEFAULTS, rule),
    onClose,
    save: (values) => {
      const payload = toRulePayload(values, { schools, students });
      return rule ? updateCalendarRuleAction(rule.id, payload) : createCalendarRuleAction(payload);
    },
  });
  const { values } = form;
  const shows = ruleFields(values.rule_type);

  function changeRuleType(ruleType: string) {
    form.set('rule_type', ruleType);
    form.set('target_type', targetTypeFor(ruleType));
  }

  return (
    <RecordForm
      title={rule ? 'Edit Rule' : 'New Rule'}
      submitLabel={rule ? 'Update Rule' : 'Create Rule'}
      saving={form.saving}
      formError={form.errors._form?.[0]}
      onSubmit={form.handleSubmit}
      onCancel={onClose}
    >
      <SelectField
        label="Rule Type"
        options={RULE_TYPES.map((type) => ({ value: type, label: type }))}
        {...form.field('rule_type')}
        onChange={changeRuleType}
      />
      {values.target_type !== 'all' && (
        <SelectField
          label="Target Type"
          options={[
            { value: 'school', label: 'School' },
            { value: 'student', label: 'Student' },
          ]}
          {...form.field('target_type')}
        />
      )}
      {values.target_type === 'school' && (
        <SelectField
          label="School"
          placeholder="Select school..."
          options={nameOptions(schools)}
          {...form.field('target_school_id')}
        />
      )}
      {values.target_type === 'student' && (
        <SelectField
          label="Student"
          placeholder="Select student..."
          options={nameOptions(students)}
          {...form.field('target_student_id')}
        />
      )}
      <div className="grid grid-cols-2 gap-4">
        <TextField label="Start Date" type="date" {...form.field('start_date')} />
        <TextField label="End Date" type="date" {...form.field('end_date')} />
      </div>
      {shows.days && (
        <FormField label="Days of Week" error={form.errors.days_of_week}>
          <DayButtons
            selected={values.days_of_week}
            onToggle={(day) => form.toggleItem('days_of_week', day)}
          />
        </FormField>
      )}
      {shows.switchDays && (
        <TextField
          label="Switch From > To (e.g. Mon>Wed)"
          placeholder="Mon>Wed"
          {...form.field('switch_from_to')}
        />
      )}
      {shows.startWeek && (
        <SelectField
          label="Start Week"
          placeholder="Select..."
          options={[
            { value: 'Absent', label: 'Absent' },
            { value: 'Present', label: 'Present' },
          ]}
          {...form.field('start_week')}
        />
      )}
      {shows.earlyTime && (
        <TextField
          label="Early Dismissal Time"
          type="time"
          {...form.field('early_dismissal_time')}
        />
      )}
      <TextAreaField
        label="Description"
        placeholder="Optional notes about this rule"
        {...form.field('description')}
      />
    </RecordForm>
  );
}
