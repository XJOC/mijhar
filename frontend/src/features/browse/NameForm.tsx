import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';

import { Button } from '../../components/Button';
import { RequestError } from '../../components/form';
import { Icon, type IconName } from '../../components/icons';
import { t } from '../../i18n';

interface NameFormProps {
  initial?: string;
  /** What the field is called for a screen reader, and its placeholder. */
  label: string;
  submitLabel: string;
  /** The line under the field; an empty name replaces it with the reason in coral. */
  hint: string;
  icon?: IconName;
  pending: boolean;
  error: unknown;
  /** Rename's field fills the row; a creation row keeps it at 260px. */
  fill?: boolean;
  onSubmit: (name: string) => void;
  onCancel: () => void;
}

const FIELD =
  'h-control min-w-0 rounded-sm border border-seam-strong bg-panel px-2.5 text-control text-ink outline-none transition-colors duration-150 ease-standard placeholder:text-muted focus:border-accent aria-[invalid=true]:border-down';

/**
 * One name on one line: the inline row that creates a folder or a dashboard and
 * the one that renames. Enter saves and Escape cancels; an empty name keeps
 * focus in the field and says so (DESIGN.md, Navigation).
 */
export function NameForm({ initial = '', label, submitLabel, hint, icon, pending, error, fill = false, onSubmit, onCancel }: NameFormProps) {
  const [name, setName] = useState(initial);
  const [empty, setEmpty] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const hintId = useId();

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (name.trim() === '') {
      setEmpty(true);
      input.current?.focus();
      return;
    }
    onSubmit(name.trim());
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault();
      onCancel();
    }
  }

  return (
    <form onSubmit={submit} onKeyDown={onKeyDown} noValidate className="flex min-w-0 flex-wrap items-center gap-2">
      {icon !== undefined && <Icon name={icon} className="text-muted" />}
      <input
        ref={input}
        value={name}
        disabled={pending}
        onChange={(event) => {
          setName(event.target.value);
          setEmpty(false);
        }}
        aria-label={label}
        placeholder={label}
        aria-invalid={empty}
        aria-describedby={hintId}
        autoComplete="off"
        className={`${FIELD} ${fill ? 'min-w-40 flex-1' : 'w-65 max-phone:w-full'}`}
      />
      <Button type="submit" variant="primary" disabled={pending}>
        {pending ? t('form.saving') : submitLabel}
      </Button>
      <Button disabled={pending} onClick={onCancel}>
        {t('action.cancel')}
      </Button>
      <span id={hintId} className={`basis-full text-label-small ${empty ? 'text-down' : 'text-muted'}`}>
        {empty ? t('browse.name_empty') : hint}
      </span>
      <RequestError error={error} />
    </form>
  );
}
