'use client';

import { Checkbox, SelectField, TextField } from '@/asp/_components/ui/RecordForm/fields';
import type { FieldBinding } from '@/asp/_hooks/useRecordForm';
import { sameName } from '@/asp/_lib/import/parse';

type Named = { id: string; name: string };
/** A listed school, and whether it is on the current routes. */
export type ListedSchool = Named & { served: boolean };

export interface SchoolValues {
  school: string;
  new_name: string;
  new_address: string;
  new_time: string;
}

/** The school parts of a form as the server reads them: one of three, never more. */
export function schoolPayload(values: SchoolValues, newSchool: boolean) {
  const prospect = values.school.startsWith('prospect:') ? values.school.slice(9) : '';
  return {
    school_id: newSchool || prospect ? '' : values.school,
    prospect_id: newSchool ? '' : prospect,
    new_school: newSchool
      ? { name: values.new_name, address: values.new_address, dismissal_time: values.new_time }
      : null,
  };
}

interface SchoolFieldsProps {
  field: (key: keyof SchoolValues) => FieldBinding;
  newName: string;
  newSchool: boolean;
  onNewSchool: (newSchool: boolean) => void;
  schools: ListedSchool[];
  prospects: Named[];
  /** Every school, switched-off ones too: a typed name matching one means that one. */
  known: Named[];
}

/** Picks a school, or takes enough about a new one to find it on the map and time its pickup. */
export function SchoolFields(props: SchoolFieldsProps) {
  const { field, newName, newSchool, onNewSchool, schools, prospects, known } = props;
  const typed = sameName(newName);
  const lookalike = typed
    ? [...known, ...prospects].find((school) => sameName(school.name) === typed)
    : undefined;
  const label = (name: string, served: boolean) => (served ? name : `${name} (not served yet)`);
  const options = [
    ...schools.map((s) => ({ value: s.id, label: label(s.name, s.served) })),
    ...prospects.map((p) => ({ value: `prospect:${p.id}`, label: label(p.name, false) })),
  ].sort((a, b) => a.label.localeCompare(b.label));
  return (
    <div className="mb-4">
      {!newSchool && (
        <SelectField
          label="School"
          placeholder="-- Select --"
          options={options}
          {...field('school')}
        />
      )}
      <Checkbox checked={newSchool} onChange={onNewSchool}>
        New school (not in the list yet)
      </Checkbox>
      {newSchool && (
        <div className="mt-3 grid gap-x-4 sm:grid-cols-3">
          <TextField label="New school" required {...field('new_name')} />
          <TextField label="Its address" required {...field('new_address')} />
          <TextField label="Lets out at" type="time" required {...field('new_time')} />
          {lookalike && (
            <p className="text-sm text-amber-800 sm:col-span-3">
              {lookalike.name} is already known: its saved details will be used.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
