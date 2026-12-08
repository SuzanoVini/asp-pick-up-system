'use client';

import { createSchoolAction, updateSchoolAction } from '@/actions/schools';
import { RecordForm } from '@/components/ui/RecordForm';
import { SelectField, TextAreaField, TextField } from '@/components/ui/RecordForm/fields';
import { initialValues, useRecordForm } from '@/hooks/useRecordForm';

interface SchoolFormProps {
  school?:
    | {
        id: string;
        name: string;
        address: string | null;
        standard_dismissal_time: string | null;
        early_dismissal_time: string | null;
        status: string;
      }
    | undefined;
  onClose: () => void;
}

const DEFAULTS = {
  name: '',
  address: '',
  standard_dismissal_time: '15:00',
  early_dismissal_time: '14:00',
  status: 'active',
};

export function SchoolForm({ school, onClose }: SchoolFormProps) {
  const form = useRecordForm({
    initial: initialValues(DEFAULTS, school),
    onClose,
    save: (values) => {
      const data = { ...values, address: values.address || null };
      return school ? updateSchoolAction(school.id, data) : createSchoolAction(data);
    },
  });

  return (
    <RecordForm
      title={school ? 'Edit School' : 'Add School'}
      submitLabel={school ? 'Update' : 'Create'}
      saving={form.saving}
      formError={form.errors._form?.[0]}
      onSubmit={form.handleSubmit}
      onCancel={onClose}
    >
      <TextField label="Name" required {...form.field('name')} />
      <TextAreaField label="Address" {...form.field('address')} />
      <div className="grid grid-cols-2 gap-4">
        <TextField label="Dismissal Time" type="time" {...form.field('standard_dismissal_time')} />
        <TextField
          label="Early Dismissal Time"
          type="time"
          {...form.field('early_dismissal_time')}
        />
      </div>
      {school && (
        <SelectField
          label="Status"
          options={[
            { value: 'active', label: 'Active' },
            { value: 'inactive', label: 'Inactive' },
          ]}
          {...form.field('status')}
        />
      )}
    </RecordForm>
  );
}
