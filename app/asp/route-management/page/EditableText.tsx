'use client';

import { type KeyboardEvent, useState } from 'react';

interface EditableTextProps {
  label: string;
  value: string;
  placeholder?: string;
  className?: string;
  maxLength?: number;
  onSave: (value: string) => void;
}

/** A small text box that saves on Enter or when left, if it changed. */
export function EditableText(props: EditableTextProps) {
  const { label, value, placeholder, className = '', onSave, maxLength = 50 } = props;
  const [draft, setDraft] = useState(value);
  const [saved, setSaved] = useState(value);
  // Follow a change made elsewhere, such as a school-wide one.
  if (saved !== value) {
    setSaved(value);
    setDraft(value);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    event.stopPropagation();
    if (event.key === 'Enter') {
      event.currentTarget.blur();
    }
  }

  return (
    <input
      aria-label={label}
      placeholder={placeholder}
      value={draft}
      maxLength={maxLength}
      onClick={(event) => event.stopPropagation()}
      onChange={(event) => setDraft(event.target.value)}
      onKeyDown={onKeyDown}
      onBlur={() => draft.trim() !== value && onSave(draft.trim())}
      className={`rounded border border-gray-300 px-1 py-0.5 text-xs ${className}`}
    />
  );
}
