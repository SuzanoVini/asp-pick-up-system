'use client';

import { createCalendarRuleAction, updateCalendarRuleAction } from '@/asp/_actions/calendar-rules';
import { FormField } from '@/asp/_components/ui/FormField';
import { RecordForm } from '@/asp/_components/ui/RecordForm';
import {
  Checkbox,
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

/** The other children ticked, for a rule for one student only. */
function alsoForOf(values: { target_type: string; target_student_id: string; also_for: string[] }) {
  return values.target_type === 'student'
    ? values.also_for.filter((id) => id !== values.target_student_id)
    : [];
}

interface OtherChildrenProps {
  students: NamedRecord[];
  chosen: string;
  selected: string[];
  onToggle: (id: string) => void;
}

/** More children to give the same rule, siblings for example. Each gets its own copy. */
function OtherChildren({ students, chosen, selected, onToggle }: OtherChildrenProps) {
  const others = students.filter((student) => student.id !== chosen);
  return (
    <FormField label="Same rule for other children too (siblings, for example)" error={undefined}>
      <div className="max-h-40 space-y-1 overflow-y-auto rounded-md border border-gray-200 p-2">
        {others.map((student) => (
          <div key={student.id}>
            <Checkbox checked={selected.includes(student.id)} onChange={() => onToggle(student.id)}>
              {student.name}
            </Checkbox>
          </div>
        ))}
      </div>
      {selected.length > 0 && (
        <p className="mt-1 text-xs text-gray-500">
          Saves {selected.length + 1} rules, one per child, each editable on its own.
        </p>
      )}
    </FormField>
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
      const records = { schools, students };
      const payload = toRulePayload(values, records);
      return rule
        ? updateCalendarRuleAction(rule.id, payload)
        : createCalendarRuleAction(payload, alsoForOf(values));
    },
  });
  const { values } = form;
  const shows = ruleFields(values.rule_type);

  function changeRuleType(ruleType: string) {
    form.set('rule_type', ruleType);
    changeTarget(targetTypeFor(ruleType));
  }

  // Children ticked for one student's rule do not carry over to a rule for a school or everyone.
  function changeTarget(targetType: string) {
    form.set('target_type', targetType);
    form.set('also_for', []);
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
        field={(name) =>
          name === 'target_type'
            ? { ...form.field('target_type'), onChange: changeTarget }
            : form.field(name)
        }
        schools={schools}
        students={students}
      />
      {!rule && values.target_type === 'student' && (
        <OtherChildren
          students={students}
          chosen={values.target_student_id}
          selected={values.also_for.filter((id) => id !== values.target_student_id)}
          onToggle={(id) => form.toggleItem('also_for', id)}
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
      <RulePreview
        ruleId={rule?.id}
        payload={() => toRulePayload(values, { schools, students })}
        alsoFor={() => alsoForOf(values)}
      />
      <TextAreaField
        label="Description"
        placeholder="Optional notes about this rule"
        {...form.field('description')}
      />
    </RecordForm>
  );
}
