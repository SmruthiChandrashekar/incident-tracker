import { useId } from 'react';

const BASE =
  'block w-full rounded-md border bg-white px-3 py-2 text-sm shadow-sm outline-none focus:ring-2';
const NORMAL = 'border-slate-300 focus:border-slate-500 focus:ring-slate-200';
const INVALID = 'border-red-400 focus:ring-red-200';

// A labelled input, select or textarea with its hint and error underneath.
//   <FormField label="Name" value={...} onChange={...} error={fieldErrors.name} />
//   <FormField as="select" label="Severity" ...><option>...</option></FormField>
export function FormField({ as: Control = 'input', label, hint, error, children, ...props }) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint && hintId, error && errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-sm font-medium text-slate-700">
        {label}
      </label>
      <Control
        id={id}
        aria-invalid={Boolean(error)}
        aria-describedby={describedBy}
        className={`${BASE} ${error ? INVALID : NORMAL}`}
        {...props}
      >
        {children}
      </Control>
      {hint && !error && (
        <p id={hintId} className="text-xs text-slate-500">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
