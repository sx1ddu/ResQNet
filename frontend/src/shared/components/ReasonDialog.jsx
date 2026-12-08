import React, { useEffect, useRef, useState } from 'react';
import { VALIDATION } from '../constants/validation.js';

export function ReasonDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  minLength = VALIDATION.REASON_MIN,
  onConfirm,
  onClose,
}) {
  const dialogRef = useRef(null);
  const inputRef = useRef(null);
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (open) {
      setReason('');
      setErr('');
      if (!el.open && typeof el.showModal === 'function') {
        el.showModal();
      }
      inputRef.current?.focus();
    } else if (el.open && typeof el.close === 'function') {
      el.close();
    }
  }, [open]);

  if (!open) return <dialog ref={dialogRef} className="hidden" />;

  const submit = (e) => {
    e.preventDefault();
    const trimmed = reason.trim();
    if (trimmed.length < minLength) {
      setErr(`Please provide at least ${minLength} characters.`);
      return;
    }
    onConfirm(trimmed);
  };

  return (
    <dialog
      ref={dialogRef}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      aria-labelledby="reason-dialog-title"
      className="p-0 rounded-panel border border-line bg-white dark:bg-surfaceDark-panel text-ink-950 dark:text-white shadow-xl max-w-md w-full backdrop:bg-black/50"
    >
      <form onSubmit={submit} className="p-5 space-y-4">
        <h3 id="reason-dialog-title" className="text-base font-bold">
          {title}
        </h3>
        {description && <p className="text-xs text-slate-600 dark:text-slate-300">{description}</p>}
        <div>
          <label htmlFor="reason-textarea" className="block text-xs font-semibold mb-1">
            Reason
          </label>
          <textarea
            id="reason-textarea"
            ref={inputRef}
            rows={3}
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              setErr('');
            }}
            maxLength={VALIDATION.REASON_MAX}
            className="w-full rounded-control border border-line dark:border-surfaceDark-border bg-white dark:bg-ink-950 p-2.5 text-xs"
            placeholder="Explain this action (5–500 characters)…"
          />
          {err && <p className="text-xs text-coral-700 mt-1">{err}</p>}
        </div>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-control border border-line text-xs font-medium"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-4 py-1.5 rounded-control bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
          >
            {confirmLabel}
          </button>
        </div>
      </form>
    </dialog>
  );
}
