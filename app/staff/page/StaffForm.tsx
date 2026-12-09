'use client';

import { createStaffAction, updateStaffAction } from '@/actions/staff';
import { FormField } from '@/components/ui/FormField';
import { RecordForm } from '@/components/ui/RecordForm';
import { Checkbox, CheckboxList, TextField } from '@/components/ui/RecordForm/fields';
import { initialValues, useRecordForm } from '@/hooks/useRecordForm';
import { WEEKDAYS } from '@/lib/utils/weekdays';

export interface Staff {
  id: string;
  name: string;
  capabilities: string[];
  standing_days: string[];
  is_active: boolean;
}

interface StaffFormProps {
  staff?: Staff | undefined;
  roles: readonly string[];
  onClose: () => void;
}

const DEFAULTS = {
  name: '',
  capabilities: ['driver'],
  standing_days: [...WEEKDAYS] as string[],
  is_active: true,
};

export function StaffForm({ staff, roles, onClose }: StaffFormProps) {
  const form = useRecordForm({
    initial: initialValues(DEFAULTS, staff),
    onClose,
    validate: (values) =>
      values.capabilities.length === 0 ? { capabilities: ['Choose at least one role'] } : null,
    save: (values) => (staff ? updateStaffAction(staff.id, values) : createStaffAction(values)),
  });

  return (
    <RecordForm
      title={staff ? 'Edit Staff' : 'Add Staff'}
      submitLabel={staff ? 'Update' : 'Create'}
      saving={form.saving}
      formError={form.errors._form?.[0]}
      onSubmit={form.handleSubmit}
      onCancel={onClose}
    >
      <TextField label="Name" required {...form.field('name')} />
      <CheckboxList
        label="Roles"
        required
        items={[...new Set([...roles, ...(staff?.capabilities ?? [])])]}
        selected={form.values.capabilities}
        onToggle={(item) => form.toggleItem('capabilities', item)}
        error={form.errors.capabilities}
      />
      <CheckboxList
        label="Works on"
        items={WEEKDAYS}
        selected={form.values.standing_days}
        onToggle={(item) => form.toggleItem('standing_days', item)}
      />
      {staff && (
        <FormField label="Active">
          <Checkbox
            checked={form.values.is_active}
            onChange={(checked) => form.set('is_active', checked)}
          >
            Staff member is active
          </Checkbox>
        </FormField>
      )}
    </RecordForm>
  );
}
