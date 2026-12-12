'use client';

import { createCalendarRuleAction, updateCalendarRuleAction } from '@/asp/_actions/calendar-rules';
import { FormField } from '@/asp/_components/ui/FormField';
import { RecordForm } from '@/asp/_components/ui/RecordForm';
import {
  nameOptions,
  SelectField,
  TextAreaField,
  TextField,
} from '@/asp/_components/ui/RecordForm/fields';
import { type FieldBinding, initialValues, useRecordForm } from '@/asp/_hooks/useRecordForm';
import type { RuleType } from '@/asp/_lib/engine/types';
import { STUDENT_ONLY_TYPES } from '@/asp/_lib/schemas/calendar-rule';
import { WEEKDAYS } from '@/asp/_lib/utils/weekdays';
import type { CalendarRuleRecord } from '@/asp/_types/calendar-rule';
import { RulePreview } from './RuleForm/RulePreview';
import {
  newRuleValues,
  type RuleTypeNames,
  ruleFields,
  ruleTypeName,
  selectableTypes,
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
  offeredTypes: RuleType[];
  typeNames: RuleTypeNames;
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

interface SwitchDaysProps {
  value: string;
  onChange: (value: string) => void;
  error: string[] | undefined;
}

function SwitchDays({ value, onChange, error }: SwitchDaysProps) {
  const [from = '', to = ''] = value.split('>');
  const days = WEEKDAYS.map((day) => ({ value: day, label: day }));
  return (
    <div className="grid grid-cols-2 gap-4">
      <SelectField
        label="Instead of"
        options={days}
        value={from}
        onChange={(day) => onChange(`${day}>${to}`)}
        error={error}
      />
      <SelectField
        label="Comes on"
        options={days}
        value={to}
        onChange={(day) => onChange(`${from}>${day}`)}
        error={undefined}
      />
    </div>
  );
}

interface RuleTargetProps {
  ruleType: string;
  targetType: string;
  field: (name: 'target_type' | 'target_school_id' | 'target_student_id') => FieldBinding;
  schools: NamedRecord[];
  students: NamedRecord[];
}

function RuleTarget({ ruleType, targetType, field, schools, students }: RuleTargetProps) {
  return (
    <>
      {!STUDENT_ONLY_TYPES.includes(ruleType) && (
        <SelectField
          label="Applies to"
          options={[
            { value: 'all', label: 'Everyone' },
            { value: 'school', label: 'One school' },
            { value: 'student', label: 'One student' },
          ]}
          {...field('target_type')}
        />
      )}
      {targetType === 'school' && (
        <SelectField
          label="School"
          placeholder="Select school..."
          options={nameOptions(schools)}
          {...field('target_school_id')}
        />
      )}
      {targetType === 'student' && (
        <SelectField
          label="Student"
          placeholder="Select student..."
          options={nameOptions(students)}
          {...field('target_student_id')}
        />
      )}
    </>
  );
}

export function RuleForm({
  rule,
  schools,
  students,
  offeredTypes,
  typeNames,
  onClose,
}: RuleFormProps) {
  const types = selectableTypes(offeredTypes, rule?.rule_type);
  const form = useRecordForm({
    initial: initialValues(newRuleValues(types), rule),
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
        options={types.map((type) => ({ value: type, label: ruleTypeName(type, typeNames) }))}
        {...form.field('rule_type')}
        onChange={changeRuleType}
      />
      <RuleTarget
        ruleType={values.rule_type}
        targetType={values.target_type}
        field={form.field}
        schools={schools}
        students={students}
      />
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
        <SwitchDays
          value={values.switch_from_to}
          onChange={(value) => form.set('switch_from_to', value)}
          error={form.errors.switch_from_to}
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
      <RulePreview ruleId={rule?.id} payload={() => toRulePayload(values, { schools, students })} />
      <TextAreaField
        label="Description"
        placeholder="Optional notes about this rule"
        {...form.field('description')}
      />
    </RecordForm>
  );
}
