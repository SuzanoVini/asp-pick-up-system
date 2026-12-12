'use client';

import { addChildAction } from '@/asp/_actions/students';
import { FormField } from '@/asp/_components/ui/FormField';
import { RecordForm } from '@/asp/_components/ui/RecordForm';
import {
  Checkbox,
  nameOptions,
  SelectField,
  TextAreaField,
  TextField,
} from '@/asp/_components/ui/RecordForm/fields';
import { useRecordForm } from '@/asp/_hooks/useRecordForm';
import { WeekSchedule } from '@/asp/enrollments/page/EnrollmentForm/WeekSchedule';

export interface NewChildDefaults {
  start_date: string;
  end_date: string;
  contract_days: string[];
  required: string[];
}

interface AddChildFormProps {
  schools: { id: string; name: string }[];
  defaults: NewChildDefaults;
  onClose: () => void;
}

const PARENT_FIELDS = ['name', 'phone', 'email'] as const;

function emptyChild(defaults: NewChildDefaults) {
  return {
    name: '',
    school_id: '',
    date_of_birth: '',
    first_pickup_date: '',
    dismissal_time: '',
    early_dismissal_time: '',
    home_address: '',
    uses_home_drop_off: false,
    comments_pickup: '',
    start_date: defaults.start_date,
    end_date: defaults.end_date,
    contract_days: defaults.contract_days,
    drop_off_days: [] as string[],
    parent1_name: '',
    parent1_phone: '',
    parent1_email: '',
    parent2_name: '',
    parent2_phone: '',
    parent2_email: '',
  };
}

type Values = ReturnType<typeof emptyChild>;

const PARENT_KEYS = [1, 2].flatMap((number) =>
  PARENT_FIELDS.map((field) => `parent${number}_${field}`)
);

function toInput(values: Values) {
  const parent = (number: 1 | 2) => ({
    name: values[`parent${number}_name`],
    phone: values[`parent${number}_phone`],
    email: values[`parent${number}_email`],
  });
  const child = Object.fromEntries(
    Object.entries(values).filter(([key]) => !PARENT_KEYS.includes(key))
  ) as Omit<Values, `parent${1 | 2}_${(typeof PARENT_FIELDS)[number]}`>;
  return {
    ...child,
    contract_days: child.contract_days as never,
    drop_off_days: child.drop_off_days as never,
    parents: [parent(1), parent(2)],
  };
}

/** A new child, their usual week and their parents, in one form. */
export function AddChildForm({ schools, defaults, onClose }: AddChildFormProps) {
  const form = useRecordForm({
    initial: emptyChild(defaults),
    onClose,
    save: (values) => addChildAction(toInput(values)),
  });
  const required = (field: string) => defaults.required.includes(field);

  return (
    <RecordForm
      title="Add a child"
      submitLabel="Add child"
      saving={form.saving}
      formError={form.errors._form?.[0] ?? form.errors.parents?.[0]}
      onSubmit={form.handleSubmit}
      onCancel={onClose}
    >
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <TextField label="Name" required {...form.field('name')} />
        <SelectField
          label="School"
          required
          placeholder="-- Select --"
          options={nameOptions(schools)}
          {...form.field('school_id')}
        />
        <TextField
          label="Date of birth"
          type="date"
          required={required('Birth date')}
          {...form.field('date_of_birth')}
        />
        <TextField label="First pickup day" type="date" {...form.field('first_pickup_date')} />
        <TextField label="Own pickup time" type="time" {...form.field('dismissal_time')} />
        <TextField label="Own early time" type="time" {...form.field('early_dismissal_time')} />
        <TextField label="Starts" type="date" required {...form.field('start_date')} />
        <TextField label="Ends" type="date" {...form.field('end_date')} />
      </div>
      <WeekSchedule
        value={form.values}
        error={form.errors.contract_days}
        onChange={(week) => {
          form.set('contract_days', week.contract_days);
          form.set('drop_off_days', week.drop_off_days);
        }}
      />
      {([1, 2] as const).map((number) => (
        <div key={number} className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {PARENT_FIELDS.map((field) => (
            <TextField
              key={field}
              label={`Parent ${number} ${field}`}
              type={field === 'email' ? 'email' : 'text'}
              required={number === 1 && required(`Parent ${field}`)}
              {...form.field(`parent${number}_${field}`)}
            />
          ))}
        </div>
      ))}
      <TextAreaField label="Home address" {...form.field('home_address')} />
      <TextAreaField label="Pickup comments" {...form.field('comments_pickup')} />
      <FormField label="">
        <Checkbox
          checked={form.values.uses_home_drop_off}
          onChange={(checked) => form.set('uses_home_drop_off', checked)}
        >
          Uses home drop-off
        </Checkbox>
      </FormField>
    </RecordForm>
  );
}
