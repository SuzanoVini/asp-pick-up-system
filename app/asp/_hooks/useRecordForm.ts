'use client';

import { type FormEvent, useState } from 'react';

type FormErrors = Record<string, string[]>;

export interface FieldBinding {
  value: string;
  onChange: (value: string) => void;
  error: string[] | undefined;
}

interface RecordFormOptions<V> {
  initial: V;
  save: (values: V) => Promise<{ error?: unknown }>;
  onClose: () => void;
  /** Checks that run before saving. Return errors by field, or null when valid. */
  validate?: (values: V) => FormErrors | null;
}

/** Starts a form from a saved record, using the default for anything the record leaves empty. */
export function initialValues<V extends object>(defaults: V, record: object | undefined): V {
  const saved = (record ?? {}) as Partial<V>;
  const keys = Object.keys(defaults) as (keyof V)[];
  return Object.fromEntries(keys.map((key) => [key, saved[key] ?? defaults[key]])) as V;
}

/** Values, errors and saving state for a form that creates or edits one record. */
export function useRecordForm<V extends object>(options: RecordFormOptions<V>) {
  const [values, setValues] = useState(options.initial);
  const [errors, setErrors] = useState<FormErrors>({});
  const [saving, setSaving] = useState(false);

  function set<K extends keyof V>(key: K, value: V[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  function field(key: keyof V & string): FieldBinding {
    return {
      value: String(values[key] ?? ''),
      onChange: (value) => setValues((current) => ({ ...current, [key]: value })),
      error: errors[key],
    };
  }

  function toggleItem(key: keyof V & string, item: string) {
    setValues((current) => {
      const list = current[key] as string[];
      const next = list.includes(item) ? list.filter((entry) => entry !== item) : [...list, item];
      return { ...current, [key]: next };
    });
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const invalid = options.validate?.(values);
    if (invalid) {
      setErrors(invalid);
      return;
    }
    setSaving(true);
    setErrors({});
    const result = await options.save(values);
    setSaving(false);
    if (result.error) {
      setErrors(result.error as FormErrors);
    } else {
      options.onClose();
    }
  }

  return { values, errors, saving, set, field, toggleItem, handleSubmit };
}
