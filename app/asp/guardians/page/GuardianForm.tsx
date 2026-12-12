'use client';

import { createGuardianAction, updateGuardianAction } from '@/asp/_actions/guardians';
import { FormField } from '@/asp/_components/ui/FormField';
import { RecordForm } from '@/asp/_components/ui/RecordForm';
import {
  Checkbox,
  nameOptions,
  SelectField,
  TextField,
} from '@/asp/_components/ui/RecordForm/fields';
import { initialValues, useRecordForm } from '@/asp/_hooks/useRecordForm';

interface GuardianFormProps {
  guardian?:
    | {
        id: string;
        student_id: string;
        name: string;
        phone: string | null;
        email: string | null;
        is_primary: boolean;
      }
    | undefined;
  students: { id: string; name: string }[];
  onClose: () => void;
}

const DEFAULTS = { student_id: '', name: '', phone: '', email: '', is_primary: true };

export function GuardianForm({ guardian, students, onClose }: GuardianFormProps) {
  const form = useRecordForm({
    initial: initialValues(DEFAULTS, guardian),
    onClose,
    save: ({ student_id, ...values }) => {
      const data = { ...values, phone: values.phone || null, email: values.email || null };
      return guardian
        ? updateGuardianAction(guardian.id, data)
        : createGuardianAction({ student_id, ...data });
    },
  });

  return (
    <RecordForm
      title={guardian ? 'Edit Guardian' : 'Add Guardian'}
      submitLabel={guardian ? 'Update' : 'Create'}
      saving={form.saving}
      formError={form.errors._form?.[0]}
      onSubmit={form.handleSubmit}
      onCancel={onClose}
    >
      {!guardian && (
        <SelectField
          label="Student"
          required
          placeholder="-- Select Student --"
          options={nameOptions(students)}
          {...form.field('student_id')}
        />
      )}
      <TextField label="Name" required {...form.field('name')} />
      <div className="grid grid-cols-2 gap-4">
        <TextField label="Phone" type="tel" {...form.field('phone')} />
        <TextField label="Email" type="email" {...form.field('email')} />
      </div>
      <FormField label="">
        <Checkbox
          checked={form.values.is_primary}
          onChange={(checked) => form.set('is_primary', checked)}
        >
          Primary guardian
        </Checkbox>
      </FormField>
    </RecordForm>
  );
}
