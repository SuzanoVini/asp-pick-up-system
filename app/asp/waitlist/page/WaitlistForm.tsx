'use client';

import { useState } from 'react';
import { createWaitlistAction, updateWaitlistAction } from '@/asp/_actions/waitlist';
import { RecordForm } from '@/asp/_components/ui/RecordForm';
import {
  Checkbox,
  CheckboxList,
  SelectField,
  TextAreaField,
  TextField,
} from '@/asp/_components/ui/RecordForm/fields';
import { initialValues, useRecordForm } from '@/asp/_hooks/useRecordForm';
import { sameName } from '@/asp/_lib/import/parse';
import { WEEKDAYS } from '@/asp/_lib/utils/weekdays';
import type { WaitlistRow } from './page-data';

type Named = { id: string; name: string };

interface WaitlistFormProps {
  entry?: WaitlistRow | undefined;
  schools: Named[];
  prospects: Named[];
  /** Every school, switched-off ones too: a typed name matching one is added to it. */
  known: Named[];
  onClose: () => void;
}

const DEFAULTS = {
  child_name: '',
  date_of_birth: '',
  school: '',
  new_name: '',
  new_address: '',
  new_time: '',
  parent_name: '',
  parent_email: '',
  parent_phone: '',
  intended_days: [] as string[],
  notes: '',
  reply_by: '',
};
type Values = typeof DEFAULTS;

function toPayload(values: Values, newSchool: boolean) {
  const prospect = values.school.startsWith('prospect:') ? values.school.slice(9) : '';
  return {
    ...values,
    school_id: newSchool || prospect ? '' : values.school,
    prospect_id: newSchool ? '' : prospect,
    new_school: newSchool
      ? { name: values.new_name, address: values.new_address, dismissal_time: values.new_time }
      : null,
    intended_days: values.intended_days.length > 0 ? (values.intended_days as never) : null,
  };
}

function initial(entry: WaitlistRow | undefined): Values {
  const school = entry?.school_id ?? (entry?.prospect_id ? `prospect:${entry.prospect_id}` : '');
  // An older entry with only a typed school starts as a new school with that name.
  return { ...initialValues(DEFAULTS, entry), school, new_name: entry?.school_name ?? '' };
}

type Form = ReturnType<typeof useRecordForm<Values>>;

/** Enough about a school not served yet to find it on the map and time its pickup. */
function NewSchoolFields({ form, lookalike }: { form: Form; lookalike: Named | undefined }) {
  return (
    <div className="grid grid-cols-3 gap-4">
      <TextField label="New school" required {...form.field('new_name')} />
      <TextField label="Its address" required {...form.field('new_address')} />
      <TextField label="Lets out at" type="time" required {...form.field('new_time')} />
      {lookalike && (
        <p className="col-span-3 text-sm text-amber-800">
          {lookalike.name} is already known: this family will be added to it.
        </p>
      )}
    </div>
  );
}

export function WaitlistForm({ entry, schools, prospects, known, onClose }: WaitlistFormProps) {
  const [newSchool, setNewSchool] = useState(Boolean(entry?.school_name));
  const form = useRecordForm({
    initial: initial(entry),
    onClose,
    save: (values) =>
      entry
        ? updateWaitlistAction(entry.id, toPayload(values, newSchool), entry.stored)
        : createWaitlistAction(toPayload(values, newSchool)),
  });
  const options = [
    ...schools.map((school) => ({ value: school.id, label: school.name })),
    ...prospects.map((p) => ({ value: `prospect:${p.id}`, label: `${p.name} (not served yet)` })),
  ];
  const typed = sameName(form.values.new_name);
  const lookalike = typed
    ? [...known, ...prospects].find((school) => sameName(school.name) === typed)
    : undefined;

  return (
    <RecordForm
      title={entry ? 'Edit Waitlist Entry' : 'Add to Waitlist'}
      submitLabel={entry ? 'Update' : 'Add to Waitlist'}
      saving={form.saving}
      formError={form.errors._form?.[0] ?? form.errors.new_school?.[0]}
      onSubmit={form.handleSubmit}
      onCancel={onClose}
    >
      <TextField label="Child Name" required {...form.field('child_name')} />
      <div className="grid grid-cols-2 gap-4">
        <TextField label="Date of Birth" type="date" {...form.field('date_of_birth')} />
        <div>
          {!newSchool && (
            <SelectField
              label="School"
              placeholder="-- Select --"
              options={options}
              {...form.field('school')}
            />
          )}
          <Checkbox checked={newSchool} onChange={setNewSchool}>
            New school (not in the list yet)
          </Checkbox>
        </div>
      </div>
      {newSchool && <NewSchoolFields form={form} lookalike={lookalike} />}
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
