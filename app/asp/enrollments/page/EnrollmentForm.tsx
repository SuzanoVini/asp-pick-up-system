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
import { WeekSchedule } from './EnrollmentForm/WeekSchedule';

interface EnrollmentFormProps {
  enrollment?:
    | {
        id: string;
        student_id: string;
        start_date: string;
        end_date: string | null;
        contract_days: string[];
        drop_off_days: string[];
        status: string;
        notes: string | null;
      }
    | undefined;
  students: { id: string; name: string }[];
  onClose: () => void;
}

const DEFAULTS = {
  student_id: '',
  start_date: '',
  end_date: '',
  contract_days: [] as string[],
  drop_off_days: [] as string[],
  notes: '',
};

export function EnrollmentForm({ enrollment, students, onClose }: EnrollmentFormProps) {
  const form = useRecordForm({
    initial: initialValues(DEFAULTS, enrollment),
    onClose,
    validate: (values) =>
      values.contract_days.length === 0 ? { contract_days: ['Select at least one day'] } : null,
    save: ({ student_id, ...values }) => {
      const data = { ...values, end_date: values.end_date || null, notes: values.notes || null };
      return enrollment
        ? updateEnrollmentAction(enrollment.id, data)
        : createEnrollmentAction({ student_id, ...data, status: 'pending' });
    },
  });

  return (
    <RecordForm
      title={enrollment ? 'Edit Enrollment' : 'Add Enrollment'}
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
      <div className="grid grid-cols-2 gap-4">
        <TextField label="Start Date" required type="date" {...form.field('start_date')} />
        <TextField label="End Date" type="date" {...form.field('end_date')} />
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
