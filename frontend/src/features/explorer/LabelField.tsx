import { useId, type KeyboardEvent } from 'react';

import { inputClass } from '../../components/form';
import { t } from '../../i18n';
import { LABEL_MAX_CHARS } from './labelsForm';

// The count appears only near the limit, so most fields carry no extra text.
const COUNT_FROM = 50;

interface LabelFieldProps {
  /** The table or column as the database names it. */
  original: string;
  value: string;
  readOnly: boolean;
  autoFocus?: boolean;
  onChange: (value: string) => void;
}

/** Enter goes to the next field, so a long list can be filled without closing the form; Ctrl or Cmd with Enter saves. */
function onEnter(event: KeyboardEvent<HTMLInputElement>) {
  if (event.key !== 'Enter') {
    return;
  }
  event.preventDefault();
  const form = event.currentTarget.form;
  if (form === null) {
    return;
  }
  if (event.ctrlKey || event.metaKey) {
    form.requestSubmit();
    return;
  }
  const fields = [...form.querySelectorAll<HTMLInputElement>('input[type=text]')];
  fields[fields.indexOf(event.currentTarget) + 1]?.focus();
}

/** The original name in mono, and the field for the name to show with it; on a phone the field sits under the name. */
export function LabelField({ original, value, readOnly, autoFocus = false, onChange }: LabelFieldProps) {
  const id = useId();
  const length = [...value].length;
  return (
    <div className="grid grid-cols-[minmax(0,14rem)_minmax(0,1fr)] items-center gap-x-3 gap-y-1 max-phone:grid-cols-1">
      <label htmlFor={id} title={original} className="truncate text-start text-label text-ink-2">
        <bdi dir="ltr" className="font-mono text-mono-small">
          {original}
        </bdi>
      </label>
      <div className="flex flex-col gap-1">
        <input
          id={id}
          type="text"
          dir="auto"
          value={value}
          maxLength={LABEL_MAX_CHARS}
          readOnly={readOnly}
          autoFocus={autoFocus}
          placeholder={t('explorer.names_placeholder')}
          aria-label={`${t('explorer.names_placeholder')}: ${original}`}
          autoComplete="off"
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={onEnter}
          className={`${inputClass} max-phone:min-h-11`}
        />
        {length >= COUNT_FROM && (
          <span dir="ltr" className="text-end font-figure text-figure-small text-muted">
            {length}/{LABEL_MAX_CHARS}
          </span>
        )}
      </div>
    </div>
  );
}
