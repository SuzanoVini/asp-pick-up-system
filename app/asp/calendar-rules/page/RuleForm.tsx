'use client';

import { createCalendarRuleAction, updateCalendarRuleAction } from '@/asp/_actions/calendar-rules';
import { FormField } from '@/asp/_components/ui/FormField';
import { RecordForm } from '@/asp/_components/ui/RecordForm';
import {
  Checkbox,
  SelectField,
  TextAreaField,
  TextField,
} from '@/asp/_components/ui/RecordForm/fields';
import { initialValues, useRecordForm } from '@/asp/_hooks/useRecordForm';
import type { RuleType } from '@/asp/_lib/engine/types';
import { STUDENT_ONLY_TYPES } from '@/asp/_lib/schemas/calendar-rule';
import { WEEKDAYS } from '@/asp/_lib/utils/weekdays';
import type { CalendarRuleRecord } from '@/asp/_types/calendar-rule';
import { RulePreview } from './RuleForm/RulePreview';
import {
  copyIds,
  coversEveryone,
  newRuleValues,
  type RuleTypeNames,
  ruleFields,
  ruleTypeName,
  ruleValues,
  selectableTypes,
  targetTypeFor,
  toRulePayload,
} from './RuleForm/rule-values';

interface NamedRecord {
  id: string;
  name: string;
  /** No longer active, shown only because the rule being edited is for it. */
  inactive?: boolean;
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

interface TargetListProps {
  label: string;
  records: NamedRecord[];
  selected: string[];
  /** Editing one saved rule: ticking another swaps it. */
  isSingle: boolean;
  everyone: boolean;
  error: string[] | undefined;
  onChange: (selected: string[]) => void;
}

/** The schools or children a rule is for, ticked. Each gets its own copy of the rule. */
function TargetList(props: TargetListProps) {
  const { label, records, selected, isSingle, everyone, error, onChange } = props;
  const toggle = (id: string) => {
    if (selected.includes(id)) {
      onChange(selected.filter((item) => item !== id));
    } else {
      onChange(isSingle ? [id] : [...selected, id]);
    }
  };
  return (
    <FormField label={label} error={error}>
      <div className="max-h-48 space-y-1 overflow-y-auto rounded-md border border-gray-200 p-2">
        {records.map((record) => (
          <div key={record.id}>
            <Checkbox checked={selected.includes(record.id)} onChange={() => toggle(record.id)}>
              {record.name}
              {record.inactive && ' (inactive)'}
            </Checkbox>
          </div>
        ))}
      </div>
      {everyone ? (
        <p className="mt-1 text-xs font-medium text-gray-700">
          All ticked, so this saves as one rule for everyone.
        </p>
      ) : (
        selected.length > 1 && (
          <p className="mt-1 text-xs text-gray-500">
            Saves {selected.length} rules, one each, so each can be changed on its own later.
          </p>
        )
      )}
    </FormField>
  );
}

interface RuleTargetProps {
  ruleType: string;
  targetType: string;
  targets: string[];
  isEditing: boolean;
  everyone: boolean;
  errors: Record<string, string[] | undefined>;
  schools: NamedRecord[];
  students: NamedRecord[];
  onTargetType: (targetType: string) => void;
  onTargets: (targets: string[]) => void;
}

function RuleTarget(props: RuleTargetProps) {
  const { ruleType, targetType, schools, students, errors } = props;
  const isSchool = targetType === 'school';
  return (
    <>
      {!STUDENT_ONLY_TYPES.includes(ruleType) && (
        <SelectField
          label="Applies to"
          options={[
            { value: 'all', label: 'Everyone' },
            { value: 'school', label: 'Schools' },
            { value: 'student', label: 'Students' },
          ]}
          value={targetType}
          onChange={props.onTargetType}
          error={errors.target_type}
        />
      )}
      {targetType !== 'all' && (
        <TargetList
          label={isSchool ? 'Schools' : 'Students'}
          records={isSchool ? schools : students}
          selected={props.targets}
          isSingle={props.isEditing}
          everyone={props.everyone}
          error={isSchool ? errors.target_school_id : errors.target_student_id}
          onChange={props.onTargets}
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
  // A saved rule's school or child stays listed while editing, even if no longer active.
  const keep = (list: NamedRecord[], id: string | null | undefined) =>
    id && rule && !list.some((record) => record.id === id)
      ? [{ id, name: rule.target_name ?? 'Unknown', inactive: true }, ...list]
      : list;
  const records = {
    schools: keep(schools, rule?.target_school_id),
    students: keep(students, rule?.target_student_id),
    isEditing: rule !== undefined,
  };
  const form = useRecordForm({
    initial: ruleValues(initialValues(newRuleValues(types), rule), rule),
    onClose,
    save: (values) => {
      const payload = toRulePayload(values, records);
      return rule
        ? updateCalendarRuleAction(rule.id, payload)
        : createCalendarRuleAction(payload, copyIds(values, records));
    },
  });
  const { values } = form;
  const shows = ruleFields(values.rule_type);

  function changeRuleType(ruleType: string) {
    form.set('rule_type', ruleType);
    changeTarget(targetTypeFor(ruleType));
  }

  // Schools ticked do not carry over to children, nor the other way round.
  function changeTarget(targetType: string) {
    form.set('target_type', targetType);
    form.set('targets', []);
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
        options={types
          .map((type) => ({ value: type, label: ruleTypeName(type, typeNames) }))
          .sort((a, b) => a.label.localeCompare(b.label))}
        {...form.field('rule_type')}
        onChange={changeRuleType}
      />
      <RuleTarget
        ruleType={values.rule_type}
        targetType={values.target_type}
        targets={values.targets}
        isEditing={rule !== undefined}
        everyone={coversEveryone(values, records)}
        errors={form.errors}
        schools={records.schools}
        students={records.students}
        onTargetType={changeTarget}
        onTargets={(targets) => form.set('targets', targets)}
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
      <RulePreview
        ruleId={rule?.id}
        payload={() => toRulePayload(values, records)}
        alsoFor={() => copyIds(values, records)}
      />
      <TextAreaField
        label="Description"
        placeholder="Optional notes about this rule"
        {...form.field('description')}
      />
    </RecordForm>
  );
}
