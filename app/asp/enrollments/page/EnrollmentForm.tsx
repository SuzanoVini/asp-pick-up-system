'use client';

import { createEnrollmentAction, updateEnrollmentAction } from '@/asp/_actions/enrollments';
import { RecordForm } from '@/asp/_components/ui/RecordForm';
import {
  nameOptions,
  SelectField,
  TextAreaField,
  TextField,
} from '@/asp/_components/ui/RecordForm/fields';
import { initialValues, useRecordForm } from '@/asp/_hooks/useRecordForm';
import { ANSWERS } from '@/asp/_lib/utils/child-state';
import { WeekSchedule } from './EnrollmentForm/WeekSchedule';
import type { ListedEnrollment } from './page-data';

interface EnrollmentFormProps {
  enrollment?: ListedEnrollment | undefined;
  students: { id: string; name: string }[];
  schools: { id: string; name: string }[];
  newDates: { start_date: string; end_date: string };
  today: string;
  onClose: () => void;
}

const DEFAULTS = {
  student_id: '',
  start_date: '',
  end_date: '',
  contract_days: [] as string[],
  drop_off_days: [] as string[],
  status: 'active',
  school_id: '',
  dismissal_time: '',
  early_dismissal_time: '',
  notes: '',
  change_from: '',
};

function toPayload({ student_id: _student, ...values }: typeof DEFAULTS) {
  return {
    ...values,
    end_date: values.end_date || null,
    // Left empty, the school is the one the child already has.
    school_id: values.school_id || undefined,
    notes: values.notes || null,
    change_from: values.change_from || null,
  };
}

export function EnrollmentForm(props: EnrollmentFormProps) {
  const { enrollment, students, schools, newDates, today, onClose } = props;
  const form = useRecordForm({
    initial: initialValues({ ...DEFAULTS, ...newDates }, enrollment),
    onClose,
    validate: (values) =>
      values.contract_days.length === 0 ? { contract_days: ['Select at least one day'] } : null,
    save: (values) =>
      enrollment
        ? updateEnrollmentAction(enrollment.id, toPayload(values))
        : createEnrollmentAction({ student_id: values.student_id, ...toPayload(values) }),
  });
  const hasStarted = enrollment !== undefined && enrollment.start_date <= today;

  return (
    <RecordForm
      title={enrollment ? `Edit ${enrollment.name}'s enrollment` : 'Add Enrollment'}
      submitLabel={enrollment ? 'Update' : 'Create'}
      saving={form.saving}
      formError={form.errors._form?.[0]}
      onSubmit={form.handleSubmit}
      onCancel={onClose}
    >
      {!enrollment && (
        <SelectField
          label="Student"
          required
          placeholder="-- Select Student --"
          options={nameOptions(students)}
          {...form.field('student_id')}
        />
      )}
      {hasStarted && (
        <div className="mb-4 rounded-md bg-[var(--raised)] p-3">
          <TextField label="Change from" type="date" {...form.field('change_from')} />
          <p className="text-xs text-[var(--muted)]">
            With a date, the days before it keep how they were. Leave it empty only to correct a
            mistake: that changes the days already gone too.
          </p>
        </div>
      )}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <TextField label="Start Date" required type="date" {...form.field('start_date')} />
        <TextField label="End Date" type="date" {...form.field('end_date')} />
        <SelectField
          label="School"
          placeholder={enrollment ? '-- Select --' : 'The one the child has now'}
          options={nameOptions(schools)}
          {...form.field('school_id')}
        />
        <SelectField
          label="Status"
          options={['active', 'pending'].map((value) => ({
            value,
            label: ANSWERS[value] ?? value,
          }))}
          {...form.field('status')}
        />
        <TextField label="Own pickup time" type="time" {...form.field('dismissal_time')} />
        <TextField label="Own early time" type="time" {...form.field('early_dismissal_time')} />
      </div>
      <WeekSchedule
        value={form.values}
        onChange={(week) => {
          form.set('contract_days', week.contract_days);
          form.set('drop_off_days', week.drop_off_days);
        }}
        error={form.errors.contract_days}
      />
      <TextAreaField label="Notes" {...form.field('notes')} />
    </RecordForm>
  );
}
