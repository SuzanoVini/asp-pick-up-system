'use client';

import { updateStudentAction } from '@/asp/_actions/students';
import { FormField } from '@/asp/_components/ui/FormField';
import { RecordForm } from '@/asp/_components/ui/RecordForm';
import {
  Checkbox,
  nameOptions,
  SelectField,
  TextAreaField,
  TextField,
} from '@/asp/_components/ui/RecordForm/fields';
import { initialValues, useRecordForm } from '@/asp/_hooks/useRecordForm';
import type { ListedStudent } from './page-data';

interface StudentFormProps {
  student: ListedStudent;
  yearId: string;
  schools: { id: string; name: string }[];
  /** Gym members to choose from when the child wasn't matched by name and birth date. */
  members: { id: string; name: string }[];
  onClose: () => void;
}

const DEFAULTS = {
  name: '',
  school_id: '',
  date_of_birth: '',
  home_address: '',
  uses_home_drop_off: false,
  dismissal_time: '',
  early_dismissal_time: '',
  first_pickup_date: '',
  member_id: '',
  comments_pickup: '',
  comments_dropoff: '',
  also_next: false,
};

function toPayload({ also_next: _alsoNext, ...values }: typeof DEFAULTS) {
  return {
    ...values,
    member_id: values.member_id || null,
    date_of_birth: values.date_of_birth || null,
    home_address: values.home_address || null,
    dismissal_time: values.dismissal_time || null,
    early_dismissal_time: values.early_dismissal_time || null,
    first_pickup_date: values.first_pickup_date || null,
    comments_pickup: values.comments_pickup || null,
    comments_dropoff: values.comments_dropoff || null,
  };
}

export function StudentForm({ student, yearId, schools, members, onClose }: StudentFormProps) {
  const form = useRecordForm({
    initial: {
      ...initialValues(DEFAULTS, student),
      also_next: student.next?.matches ?? false,
    },
    onClose,
    save: (values) =>
      updateStudentAction(student.id, toPayload(values), {
        yearId,
        alsoNext: Boolean(student.next) && values.also_next,
      }),
  });

  return (
    <RecordForm
      title="Edit Student"
      submitLabel="Update"
      saving={form.saving}
      formError={form.errors._form?.[0]}
      onSubmit={form.handleSubmit}
      onCancel={onClose}
    >
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <TextField label="Name" required {...form.field('name')} />
        <SelectField
          label="School"
          required
          placeholder="-- Select --"
          options={nameOptions(schools)}
          {...form.field('school_id')}
        />
        <TextField label="Date of Birth" type="date" {...form.field('date_of_birth')} />
        <TextField label="First Pickup Date" type="date" {...form.field('first_pickup_date')} />
        <TextField label="Dismissal Time Override" type="time" {...form.field('dismissal_time')} />
        <TextField
          label="Early Dismissal Time Override"
          type="time"
          {...form.field('early_dismissal_time')}
        />
        <SelectField
          label="Gym member"
          placeholder="Match by name and birth date"
          options={nameOptions(members)}
          {...form.field('member_id')}
        />
      </div>
      <TextAreaField label="Home Address" {...form.field('home_address')} />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <TextAreaField label="Pickup Comments" {...form.field('comments_pickup')} />
        <TextAreaField label="Drop-off Comments" {...form.field('comments_dropoff')} />
      </div>
      <div className="mt-2 flex gap-6">
        <FormField label="">
          <Checkbox
            checked={form.values.uses_home_drop_off}
            onChange={(checked) => form.set('uses_home_drop_off', checked)}
          >
            Uses home drop-off
          </Checkbox>
        </FormField>
        {student.next && (
          <FormField label="">
            <Checkbox
              checked={form.values.also_next}
              onChange={(checked) => form.set('also_next', checked)}
            >
              Also change {student.next.name}
            </Checkbox>
          </FormField>
        )}
      </div>
    </RecordForm>
  );
}
