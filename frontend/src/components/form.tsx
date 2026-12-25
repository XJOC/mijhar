import { useEffect, useId, useRef, type FormEvent, type ReactNode } from 'react';

import { errorMessage } from '../api/errors';
import { t, type MessageKey } from '../i18n';
import { Button, WAITING } from './Button';

// DESIGN.md's field: the card's colour inside a line that reads, tall enough for a finger.
export const inputClass =
  'min-h-field w-full rounded-md border border-seam-strong bg-panel px-2.75 py-1 text-control text-ink transition-colors duration-150 ease-standard placeholder:text-muted hover:border-muted disabled:opacity-60 aria-[invalid=true]:border-down';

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
      <label htmlFor={id} className="text-label font-medium text-ink-2">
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
  /** What a screen reader hears, when the visible label alone does not say which row it is. */
  name?: string;
}

export function Checkbox({ label, checked, disabled = false, onChange, name }: CheckboxProps) {
  return (
    <label className="flex items-center gap-2 text-control">
      <input
        type="checkbox"
        aria-label={name}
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
  /** False when another button on the screen is the one primary action right now. */
  primary?: boolean;
  children: ReactNode;
}

/** The person goes on from the first field that was marked wrong. */
function toWrongField(form: HTMLFormElement | null) {
  form?.querySelector<HTMLElement>('[aria-invalid=true]')?.focus();
}

/** Every admin form: fields, then the submit button and the server's answer side by side. */
export function Form({ onSubmit, submitLabel, pending, error, actions, primary = true, children }: FormProps) {
  const form = useRef<HTMLFormElement>(null);
  // The server's answer can mark a field as well, such as an email that is taken.
  useEffect(() => {
    if (!pending) {
      toWrongField(form.current);
    }
  }, [pending]);
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) {
      return;
    }
    onSubmit();
    // A save that was not sent marks its fields in the render that follows.
    requestAnimationFrame(() => toWrongField(form.current));
  }
  return (
    <form ref={form} onSubmit={handleSubmit} noValidate className="flex flex-col gap-3">
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant={primary ? 'primary' : 'secondary'} aria-disabled={pending} className={WAITING}>
          {pending ? t('form.saving') : submitLabel}
        </Button>
        {actions}
        <RequestError error={error} />
      </div>
    </form>
  );
}
