'use client';

import { useState } from 'react';
import { createWaitlistAction, updateWaitlistAction } from '@/asp/_actions/waitlist';
import { RecordForm } from '@/asp/_components/ui/RecordForm';
import {
  Checkbox,
  CheckboxList,
  nameOptions,
  SelectField,
  TextAreaField,
  TextField,
} from '@/asp/_components/ui/RecordForm/fields';
import { initialValues, useRecordForm } from '@/asp/_hooks/useRecordForm';
import { WEEKDAYS } from '@/asp/_lib/utils/weekdays';
import type { WaitlistRow } from './page-data';

interface WaitlistFormProps {
  entry?: WaitlistRow | undefined;
  schools: { id: string; name: string }[];
  onClose: () => void;
}

const DEFAULTS = {
  child_name: '',
  date_of_birth: '',
  school_id: '',
  school_name: '',
  parent_name: '',
  parent_email: '',
  parent_phone: '',
  intended_days: [] as string[],
  notes: '',
  reply_by: '',
};

function toPayload(values: typeof DEFAULTS, newSchool: boolean) {
  return {
    ...values,
    // The tick box decides which school is kept.
    school_id: newSchool ? '' : values.school_id,
    school_name: newSchool ? values.school_name : '',
    intended_days: values.intended_days.length > 0 ? (values.intended_days as never) : null,
  };
}

export function WaitlistForm({ entry, schools, onClose }: WaitlistFormProps) {
  // An entry with a typed school and none from the list is a new school.
  const [newSchool, setNewSchool] = useState(Boolean(entry?.school_name && !entry.school_id));
  const form = useRecordForm({
    initial: initialValues(DEFAULTS, entry),
    onClose,
    save: (values) =>
      entry
        ? updateWaitlistAction(entry.id, toPayload(values, newSchool))
        : createWaitlistAction(toPayload(values, newSchool)),
  });

  return (
    <RecordForm
      title={entry ? 'Edit Waitlist Entry' : 'Add to Waitlist'}
      submitLabel={entry ? 'Update' : 'Add to Waitlist'}
      saving={form.saving}
      formError={form.errors._form?.[0]}
      onSubmit={form.handleSubmit}
      onCancel={onClose}
    >
      <TextField label="Child Name" required {...form.field('child_name')} />
      <div className="grid grid-cols-2 gap-4">
        <TextField label="Date of Birth" type="date" {...form.field('date_of_birth')} />
        <div>
          {newSchool ? (
            <TextField label="New school" {...form.field('school_name')} />
          ) : (
            <SelectField
              label="School"
              placeholder="-- Select --"
              options={nameOptions(schools)}
              {...form.field('school_id')}
            />
          )}
          <Checkbox checked={newSchool} onChange={setNewSchool}>
            New school (not in the list yet)
          </Checkbox>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-4">
        <TextField label="Parent Name" {...form.field('parent_name')} />
        <TextField label="Parent Email" type="email" {...form.field('parent_email')} />
        <TextField label="Parent Phone" type="tel" {...form.field('parent_phone')} />
      </div>
      <CheckboxList
        label="Intended Days"
        items={WEEKDAYS}
        selected={form.values.intended_days}
        onToggle={(day) => form.toggleItem('intended_days', day)}
      />
      {entry?.status === 'offered' && (
        <TextField label="Reply by" type="date" {...form.field('reply_by')} />
      )}
      <TextAreaField label="Notes" {...form.field('notes')} />
    </RecordForm>
  );
}
