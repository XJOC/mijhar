import { useId, useMemo, useState, type KeyboardEvent } from 'react';

import type { Me, User } from '../../api/types';
import { IconButton } from '../../components/Button';
import { inputClass } from '../../components/form';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { fill } from '../dashboards/drill';
import { matchUsers, type Eligibility } from './recipients';

/** The most people one alert or report can reach (the store's limit). */
export const MAX_RECIPIENTS = 50;

type CanChoose = (user: User) => Eligibility;

function reasonText(eligible: Eligibility, folderName: string): string {
  if (eligible.ok) {
    return '';
  }
  if (eligible.reason === 'folder') {
    return fill(t('mail.no_access'), { folder: folderName });
  }
  return t(eligible.reason === 'checking' ? 'mail.checking' : 'mail.check_failed');
}

interface OptionsProps {
  id: string;
  options: readonly User[];
  active: number;
  text: string;
  eligibility: CanChoose;
  folderName: string;
  onPick: (user: User) => void;
}

function Options({ id, options, active, text, eligibility, folderName, onPick }: OptionsProps) {
  return (
    <ul id={id} role="listbox" aria-label={t('mail.recipients_search')} className="absolute inset-x-0 top-full z-30 mt-1 max-h-64 overflow-auto rounded-md border border-seam-strong bg-panel-2 p-1">
      {options.length === 0 && (
        <li role="presentation" className="px-2.5 py-2 text-label text-ink-2 text-pretty">
          {text.includes('@') ? t('mail.unknown_email') : t('mail.no_match')}
        </li>
      )}
      {options.map((user, index) => {
        const eligible = eligibility(user);
        return (
          <li
            key={user.id}
            id={`${id}-${String(user.id)}`}
            role="option"
            aria-selected={index === active && eligible.ok}
            aria-disabled={!eligible.ok}
            // The mouse acts on press, before the input loses focus and closes the list.
            onMouseDown={(event) => {
              event.preventDefault();
              onPick(user);
            }}
            className="flex cursor-pointer items-baseline justify-between gap-2.5 rounded-sm px-2.5 py-1.75 text-control aria-disabled:cursor-default aria-disabled:text-muted aria-selected:bg-panel aria-selected:ring-1 aria-selected:ring-accent aria-selected:ring-inset"
          >
            <span>
              {user.name}
              {!eligible.ok && <small className="text-label-small text-muted"> {reasonText(eligible, folderName)}</small>}
            </span>
            <span dir="ltr" className="font-mono text-mono-small text-muted">
              {user.email}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

interface ChosenProps {
  people: readonly User[];
  meId: number;
  onRemove: (id: number) => void;
}

function Chosen({ people, meId, onRemove }: ChosenProps) {
  if (people.length === 0) {
    return <p className="rounded-md border border-dashed border-seam-strong px-3 py-2.5 text-label text-ink-2">{t('mail.recipients_none')}</p>;
  }
  return (
    <ul>
      {people.map((user) => (
        <li key={user.id} className="flex min-h-field items-center gap-2.5 border-b border-grid py-0.75 text-control last:border-b-0 max-phone:min-h-11">
          <span className="shrink-0">
            {user.name}
            {user.id === meId && <span className="text-muted"> {t('mail.you')}</span>}
          </span>
          <span dir="ltr" className="min-w-0 flex-1 truncate text-end font-mono text-mono-small text-muted">
            {user.email}
          </span>
          <IconButton label={fill(t('mail.remove'), { name: user.name })} onClick={() => onRemove(user.id)}>
            <Icon name="close" size={16} />
          </IconButton>
        </li>
      ))}
    </ul>
  );
}

/** The next row an arrow key lands on: only rows that may be chosen are visited, and the walk wraps. */
function stepActive(options: readonly User[], active: number, step: number, eligibility: CanChoose): number {
  const allowed = options.flatMap((user, index) => (eligibility(user).ok ? [index] : []));
  return allowed[(allowed.indexOf(active) + step + allowed.length) % allowed.length] ?? 0;
}

interface InputProps {
  listId: string;
  open: boolean;
  text: string;
  disabled: boolean;
  activeId: string | undefined;
  onFocus: () => void;
  onBlur: () => void;
  onText: (text: string) => void;
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
}

function PickerInput({ listId, open, text, disabled, activeId, onFocus, onBlur, onText, onKeyDown }: InputProps) {
  return (
    <input
      role="combobox"
      aria-expanded={open}
      aria-controls={listId}
      aria-autocomplete="list"
      aria-activedescendant={activeId}
      aria-label={t('mail.recipients_search')}
      autoComplete="off"
      value={text}
      placeholder={t('mail.recipients_search')}
      disabled={disabled}
      className={inputClass}
      onFocus={onFocus}
      onBlur={onBlur}
      onChange={(event) => onText(event.target.value)}
      onKeyDown={onKeyDown}
    />
  );
}

interface RecipientsPickerProps {
  /** Every user; only the active ones can be chosen, and a chosen one who was deactivated since still shows. */
  users: readonly User[];
  me: Me;
  selected: readonly number[];
  onChange: (ids: number[]) => void;
  /** Whether a person may be chosen, and why not when they may not. */
  eligibility: CanChoose;
  folderName: string;
  /** Called when the box is first used, so the permissions can be fetched only then. */
  onOpen?: () => void;
}

/**
 * The combobox of people who may receive (docs/design/schedule.md, Editor). Those who may not open the card's
 * folder are listed dimmed with the reason and cannot be chosen; an email that belongs to no user says how to
 * add one. Alerts and scheduled reports share it, because both rest on the same permission rule.
 */
export function RecipientsPicker({ users, me, selected, onChange, eligibility, folderName, onOpen }: RecipientsPickerProps) {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  // The people who may be chosen come first, so the highlighted row is always one Enter accepts.
  const ordered = useMemo(
    () => matchUsers(users, text, selected).sort((a, b) => Number(eligibility(b).ok) - Number(eligibility(a).ok)),
    [users, text, selected, eligibility],
  );
  const full = selected.length >= MAX_RECIPIENTS;
  const current = ordered[active];

  function pick(user: User | undefined) {
    if (user !== undefined && eligibility(user).ok && !full) {
      onChange([...selected, user.id]);
      setText('');
      setActive(0);
    }
  }

  function onKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      setActive(stepActive(ordered, active, event.key === 'ArrowDown' ? 1 : -1, eligibility));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      pick(current);
    } else if (event.key === 'Escape') {
      setOpen(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <PickerInput
          listId={listId}
          open={open}
          text={text}
          disabled={full}
          activeId={open && current !== undefined && eligibility(current).ok ? `${listId}-${String(current.id)}` : undefined}
          onFocus={() => {
            setOpen(true);
            onOpen?.();
          }}
          onBlur={() => setOpen(false)}
          onText={(next) => {
            setText(next);
            setActive(0);
            setOpen(true);
          }}
          onKeyDown={onKey}
        />
        {open && <Options id={listId} options={ordered} active={active} text={text} eligibility={eligibility} folderName={folderName} onPick={pick} />}
      </div>
      {full && <p className="text-label-small text-muted">{t('mail.limit')}</p>}
      <Chosen people={selected.flatMap((id) => users.filter((user) => user.id === id))} meId={me.id} onRemove={(id) => onChange(selected.filter((item) => item !== id))} />
    </div>
  );
}
