'use client';

import { createStaffAction, updateStaffAction } from '@/actions/staff';
import { FormField } from '@/components/ui/FormField';
import { RecordForm } from '@/components/ui/RecordForm';
import { Checkbox, CheckboxList, TextField } from '@/components/ui/RecordForm/fields';
import { initialValues, useRecordForm } from '@/hooks/useRecordForm';

interface StaffFormProps {
  staff?: { id: string; name: string; capabilities: string[]; is_active: boolean } | undefined;
  onClose: () => void;
}

const DEFAULTS = { name: '', capabilities: ['driver'], is_active: true };

export function StaffForm({ staff, onClose }: StaffFormProps) {
  const form = useRecordForm({
    initial: initialValues(DEFAULTS, staff),
    onClose,
    validate: (values) =>
      values.capabilities.length === 0
        ? { capabilities: ['At least one capability is required'] }
        : null,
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
        label="Capabilities"
        required
        items={['driver', 'helper']}
        selected={form.values.capabilities}
        onToggle={(item) => form.toggleItem('capabilities', item)}
        error={form.errors.capabilities}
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
