'use client';

import { createSchoolAction, updateSchoolAction } from '@/asp/_actions/schools';
import { FormField } from '@/asp/_components/ui/FormField';
import { RecordForm } from '@/asp/_components/ui/RecordForm';
import { SelectField, TextAreaField, TextField } from '@/asp/_components/ui/RecordForm/fields';
import { initialValues, useRecordForm } from '@/asp/_hooks/useRecordForm';
import type { Row } from '@/asp/_lib/supabase/types';
import { WeekdayTimes, type WeekdayTimeValues } from './WeekdayTimes';

interface SchoolFormProps {
  school?: Row<'asp_schools'> | undefined;
  /** The year whose times these are, when it isn't the current one. */
  yearId?: string | undefined;
  defaultTimes: { standard_dismissal_time: string; early_dismissal_time: string };
  onClose: () => void;
}

const DEFAULTS = {
  name: '',
  address: '',
  weekday_dismissal_times: {} as WeekdayTimeValues,
  status: 'active',
};

export function SchoolForm({ school, yearId, defaultTimes, onClose }: SchoolFormProps) {
  const form = useRecordForm({
    initial: initialValues({ ...DEFAULTS, ...defaultTimes }, school),
    onClose,
    save: (values) => {
      const data = { ...values, address: values.address || null };
      return school ? updateSchoolAction(school.id, data, yearId) : createSchoolAction(data);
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
      <FormField label="Weekday times" error={form.errors.weekday_dismissal_times}>
        <WeekdayTimes
          schoolName={form.values.name}
          value={form.values.weekday_dismissal_times}
          onChange={(times) => form.set('weekday_dismissal_times', times)}
        />
      </FormField>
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
