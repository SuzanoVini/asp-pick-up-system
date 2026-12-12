'use client';

import { createWaitlistAction, updateWaitlistAction } from '@/asp/_actions/waitlist';
import { RecordForm } from '@/asp/_components/ui/RecordForm';
import { CheckboxList, TextField } from '@/asp/_components/ui/RecordForm/fields';
import { initialValues, useRecordForm } from '@/asp/_hooks/useRecordForm';
import { WEEKDAYS } from '@/asp/_lib/utils/weekdays';

interface WaitlistFormProps {
  entry?:
    | {
        id: string;
        child_name: string;
        date_of_birth: string | null;
        school_name: string | null;
        parent_name: string | null;
        parent_email: string | null;
        parent_phone: string | null;
        intended_days: string[] | null;
        status: string;
      }
    | undefined;
  onClose: () => void;
}

const DEFAULTS = {
  child_name: '',
  date_of_birth: '',
  school_name: '',
  parent_name: '',
  parent_email: '',
  parent_phone: '',
  intended_days: [] as string[],
};

function toPayload(values: typeof DEFAULTS) {
  return {
    child_name: values.child_name,
    date_of_birth: values.date_of_birth || null,
    school_name: values.school_name || null,
    parent_name: values.parent_name || null,
    parent_email: values.parent_email || null,
    parent_phone: values.parent_phone || null,
    intended_days: values.intended_days.length > 0 ? values.intended_days : null,
  };
}

export function WaitlistForm({ entry, onClose }: WaitlistFormProps) {
  const form = useRecordForm({
    initial: initialValues(DEFAULTS, entry),
    onClose,
    save: (values) =>
      entry
        ? updateWaitlistAction(entry.id, toPayload(values))
        : createWaitlistAction({ ...toPayload(values), status: 'waiting' }),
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
        <TextField label="School" {...form.field('school_name')} />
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
    </RecordForm>
  );
}
