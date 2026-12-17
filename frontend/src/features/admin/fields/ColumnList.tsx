import { useId, useRef, useState, type ReactNode } from 'react';

import { inputClass } from '../../../components/form';
import { t } from '../../../i18n';
import type { Choice } from './api';
import { isPhoneColumn, matching } from './fieldPicks';

export const action = 'min-h-11 min-w-11 max-w-full rounded-md px-2 py-2 font-medium text-accent-text hover:bg-accent-wash disabled:opacity-60';
export const row = 'flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-start hover:bg-accent-wash';
const pageSize = 20;

type ListProps<T> = {
  items: T[];
  label: string;
  children: (item: T) => ReactNode;
  actions?: (filtered: boolean) => ReactNode;
};

export function SearchList<T extends { name: string }>({ items, label, children, actions }: ListProps<T>) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const start = useRef<HTMLUListElement>(null);
  const matches = matching(items, query);
  const pages = Math.ceil(matches.length / pageSize);
  const index = Math.max(0, Math.min(page, pages - 1));
  function move(next: number) {
    setPage(next);
    start.current?.focus();
    start.current?.scrollIntoView({ block: 'start' });
  }
  return (
    <div className="grid min-w-0 gap-2">
      <input
        type="search"
        dir="auto"
        aria-label={label}
        placeholder={label}
        className={inputClass + ' min-h-11! min-w-0'}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setPage(0);
        }}
      />
      {actions?.(query.trim() !== '')}
      {matches.length === 0 && <p role="status">{t('fieldPicker.noMatch')}</p>}
      <ul ref={start} tabIndex={-1} aria-label={label} className="min-w-0">
        {matches.slice(index * pageSize, (index + 1) * pageSize).map((item) => (
          <li key={item.name}>{children(item)}</li>
        ))}
      </ul>
      {pages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-1">
          <button type="button" className={action} disabled={!index} onClick={() => move(index - 1)}>
            {t('fieldPicker.previous')}
          </button>
          <bdi dir="ltr" role="status">{index + 1} / {pages}</bdi>
          <button type="button" className={action} disabled={index + 1 === pages} onClick={() => move(index + 1)}>
            {t('fieldPicker.next')}
          </button>
        </div>
      )}
    </div>
  );
}

type ColumnProps = {
  table: Choice;
  selected: string[];
  onPick: (columns: string[]) => void;
};

export function revealPhoneWarning(
  button: Pick<HTMLElement, 'scrollIntoView'> & { matches(selector: string): boolean },
  note: Pick<HTMLElement, 'scrollIntoView'> | null,
) {
  if (!note || !button.matches(':focus-visible')) return;
  note.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  // A long physical name must not push the focused action below the viewport.
  button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

export function ColumnList({ table, selected, onPick }: ColumnProps) {
  const description = useId();
  const warning = useRef<HTMLParagraphElement>(null);
  const checked = new Set(selected);
  const phone = table.columns.find(isPhoneColumn);
  if (!table.columns.length) return <p role="status">{t('fieldPicker.noColumns')}</p>;
  return (
    <SearchList
      items={table.columns}
      label={t('fieldPicker.columns')}
      actions={(filtered) => (
        <>
          {phone && (
            <p id={description} ref={warning} role="status"
              className="scroll-mt-3 text-ink-2 max-phone:scroll-mt-16 max-[320px]:scroll-mt-28">
              <bdi>{phone.name}</bdi> {t(checked.has(phone.name) ? 'fieldPicker.included' : 'fieldPicker.phone')}
            </p>
          )}
          {!filtered && (
            <div className="flex flex-wrap justify-between gap-1">
              <button
                type="button"
                className={action + ' scroll-mb-2'}
                aria-describedby={phone ? description : undefined}
                onFocus={(event) => revealPhoneWarning(event.currentTarget, warning.current)}
                disabled={selected.length === table.columns.length}
                onClick={() => onPick(table.columns.map(({ name }) => name))}
              >
                {t('fieldPicker.current')}
              </button>
              {selected.length > 0 && (
                <button type="button" className={action} onClick={() => onPick([])}>
                  {t('fieldPicker.clearTable')}
                </button>
              )}
            </div>
          )}
          <p className="text-ink-2">{t('fieldPicker.scope')}</p>
        </>
      )}
    >
      {({ name }) => (
        <label className={row}>
          <input
            type="checkbox"
            className="size-5 shrink-0 accent-accent"
            checked={checked.has(name)}
            onChange={(event) => onPick(event.target.checked ? [...selected, name] : selected.filter((item) => item !== name))}
          />
          <bdi className="min-w-0 wrap-anywhere whitespace-pre-wrap">{name}</bdi>
        </label>
      )}
    </SearchList>
  );
}
