'use client';

import { useState } from 'react';
import { createWaitlistAction, updateWaitlistAction } from '@/asp/_actions/waitlist';
import { RecordForm } from '@/asp/_components/ui/RecordForm';
import { CheckboxList, TextAreaField, TextField } from '@/asp/_components/ui/RecordForm/fields';
import { initialValues, useRecordForm } from '@/asp/_hooks/useRecordForm';
import { WEEKDAYS } from '@/asp/_lib/utils/weekdays';
import type { CheckedFamily } from './CheckSchool';
import type { WaitlistRow } from './page-data';
import { type ListedSchool, SchoolFields, schoolPayload } from './SchoolFields';

type Named = { id: string; name: string };

interface WaitlistFormProps {
  entry?: WaitlistRow | undefined;
  /** A family just checked, carried into a new entry. */
  checked?: CheckedFamily | undefined;
  schools: ListedSchool[];
  prospects: Named[];
  /** Every school, switched-off ones too: a typed name matching one is added to it. */
  known: Named[];
  /** The school years a new family can wait for, and the one on screen. */
  lists: Named[];
  list: string;
  /** Runs once the entry has saved. */
  onSaved: () => void;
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
  start_on: '',
  school_years: [] as string[],
};
type Values = typeof DEFAULTS;

function toPayload(values: Values, newSchool: boolean) {
  return {
    ...values,
    ...schoolPayload(values, newSchool),
    school_years: values.school_years.length > 0 ? values.school_years : undefined,
    intended_days: values.intended_days.length > 0 ? (values.intended_days as never) : null,
  };
}

function initial(entry: WaitlistRow | undefined): Values {
  const school = entry?.school_id ?? (entry?.prospect_id ? `prospect:${entry.prospect_id}` : '');
  // An older entry with only a typed school starts as a new school with that name.
  return { ...initialValues(DEFAULTS, entry), school, new_name: entry?.school_name ?? '' };
}

interface YearsFieldProps {
  lists: Named[];
  chosen: string[];
  onToggle: (id: string) => void;
}

/** Which school years' lists a new family goes on: now, a coming one, or both. */
function YearsField({ lists, chosen, onToggle }: YearsFieldProps) {
  if (lists.length < 2) {
    return null;
  }
  return (
    <CheckboxList
      label="Waiting for"
      items={lists.map(({ name }) => name)}
      selected={lists.filter(({ id }) => chosen.includes(id)).map(({ name }) => name)}
      onToggle={(name) => onToggle(lists.find((item) => item.name === name)?.id ?? '')}
    />
  );
}

const startsNew = ({ entry, checked }: WaitlistFormProps) =>
  checked?.newSchool ?? Boolean(entry?.school_name);

export function WaitlistForm(props: WaitlistFormProps) {
  const { entry, checked, schools, prospects, known, lists, list, onSaved, onClose } = props;
  const [newSchool, setNewSchool] = useState(startsNew(props));
  const form = useRecordForm({
    initial: { ...(checked ? { ...DEFAULTS, ...checked } : initial(entry)), school_years: [list] },
    onClose,
    save: async (values) => {
      const result: { error?: unknown } = entry
        ? await updateWaitlistAction(entry.id, toPayload(values, newSchool), entry.stored)
        : await createWaitlistAction(toPayload(values, newSchool));
      if (!result.error) {
        onSaved();
      }
      return result;
    },
  });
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
      <TextField label="Date of Birth" type="date" {...form.field('date_of_birth')} />
      <SchoolFields
        field={form.field}
        newName={form.values.new_name}
        newSchool={newSchool}
        onNewSchool={setNewSchool}
        schools={schools}
        prospects={prospects}
        known={known}
      />
      <div className="grid gap-x-4 sm:grid-cols-3">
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
      {!entry && (
        <YearsField
          lists={lists}
          chosen={form.values.school_years}
          onToggle={(id) => form.toggleItem('school_years', id)}
        />
      )}
      <TextField
        label="Could start on (if not right away)"
        type="date"
        {...form.field('start_on')}
      />
      {entry?.status === 'offered' && (
        <TextField label="Reply by" type="date" {...form.field('reply_by')} />
      )}
      <TextAreaField label="Notes" {...form.field('notes')} />
    </RecordForm>
  );
}
