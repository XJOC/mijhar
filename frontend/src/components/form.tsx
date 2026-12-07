import { useId, type FormEvent, type ReactNode } from 'react';

import { errorMessage } from '../api/errors';
import { t, type MessageKey } from '../i18n';
import { Button } from './Button';

export const inputClass =
  'w-full rounded border border-seam bg-panel px-2 py-1 disabled:opacity-60 aria-[invalid=true]:border-down';

interface FieldProps {
  label: string;
  /** Text under the field that explains it; replaced by `error` when there is one. */
  hint?: string;
  /** A failed check before sending, as a translation key. */
  error?: MessageKey | undefined;
  children: (props: { id: string; 'aria-invalid': boolean; 'aria-describedby': string | undefined }) => ReactNode;
}

/** A label, its input and the one line of text under it, wired for screen readers. */
export function Field({ label, hint, error, children }: FieldProps) {
  const id = useId();
  const noteId = `${id}-note`;
  const note = error === undefined ? hint : t(error);
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-control font-medium">
        {label}
      </label>
      {children({ id, 'aria-invalid': error !== undefined, 'aria-describedby': note === undefined ? undefined : noteId })}
      {note !== undefined && (
        <span id={noteId} className={error === undefined ? 'text-label-small text-muted' : 'text-label-small text-down'}>
          {note}
        </span>
      )}
    </div>
  );
}

interface CheckboxProps {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}

export function Checkbox({ label, checked, disabled = false, onChange }: CheckboxProps) {
  return (
    <label className="flex items-center gap-2 text-control">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="size-4 accent-accent"
      />
      {label}
    </label>
  );
}

/** The error of the last request, beside the form that sent it. */
export function RequestError({ error }: { error: unknown }) {
  if (error === null || error === undefined) {
    return null;
  }
  return (
    <span role="alert" className="text-control text-down">
      {errorMessage(error)}
    </span>
  );
}

interface FormProps {
  onSubmit: () => void;
  submitLabel: string;
  pending: boolean;
  /** The failed request, if any; shown next to the submit button. */
  error: unknown;
  /** Extra buttons placed after the submit button, such as cancel. */
  actions?: ReactNode;
  children: ReactNode;
}

/** Every admin form: fields, then the submit button and the server's answer side by side. */
export function Form({ onSubmit, submitLabel, pending, error, actions, children }: FormProps) {
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSubmit();
  }
  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-3">
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? t('form.saving') : submitLabel}
        </Button>
        {actions}
        <RequestError error={error} />
      </div>
    </form>
  );
}
