'use client';

import { createStudentAction, updateStudentAction } from '@/asp/_actions/students';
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

interface StudentFormProps {
  student?:
    | {
        id: string;
        name: string;
        school_id: string | null;
        date_of_birth: string | null;
        home_address: string | null;
        uses_home_drop_off: boolean;
        dismissal_time: string | null;
        early_dismissal_time: string | null;
        first_pickup_date: string | null;
        status: string;
        comments_pickup: string | null;
        comments_dropoff: string | null;
      }
    | undefined;
  schools: { id: string; name: string }[];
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
  status: 'active',
  comments_pickup: '',
  comments_dropoff: '',
};

const STATUS_OPTIONS = [
  { value: 'active', label: 'Active' },
  { value: 'pending', label: 'Pending' },
  { value: 'former', label: 'Former' },
];

function toPayload(values: typeof DEFAULTS) {
  return {
    ...values,
    school_id: values.school_id,
    date_of_birth: values.date_of_birth || null,
    home_address: values.home_address || null,
    dismissal_time: values.dismissal_time || null,
    early_dismissal_time: values.early_dismissal_time || null,
    first_pickup_date: values.first_pickup_date || null,
    comments_pickup: values.comments_pickup || null,
    comments_dropoff: values.comments_dropoff || null,
  };
}

export function StudentForm({ student, schools, onClose }: StudentFormProps) {
  const form = useRecordForm({
    initial: initialValues(DEFAULTS, student),
    onClose,
    save: (values) =>
      student
        ? updateStudentAction(student.id, toPayload(values))
        : createStudentAction(toPayload(values)),
  });

  return (
    <RecordForm
      title={student ? 'Edit Student' : 'Add Student'}
      submitLabel={student ? 'Update' : 'Create'}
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
        {student && (
          <SelectField label="Status" options={STATUS_OPTIONS} {...form.field('status')} />
        )}
      </div>
    </RecordForm>
  );
}
