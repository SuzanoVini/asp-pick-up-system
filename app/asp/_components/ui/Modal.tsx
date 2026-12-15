'use client';

import { X } from 'lucide-react';
import { type ReactNode, useEffect, useRef } from 'react';

interface ModalProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
}

/** A dialog on top of the page. The browser handles focus and the Escape key. */
export function Modal({ title, onClose, children }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClose={onClose}
      // Left-aligned: a dialog opened from a right-aligned cell would inherit its alignment.
      className="m-auto max-h-[90vh] w-full max-w-2xl text-left rounded-lg bg-white p-6 shadow-xl backdrop:bg-black/50"
    >
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-semibold">{title}</h2>
        <button
          type="button"
          onClick={() => ref.current?.close()}
          aria-label="Close"
          className="rounded p-1 text-gray-500 hover:text-gray-700"
        >
          <X size={18} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
