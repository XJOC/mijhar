import { useId, useRef, useState, type ReactNode } from 'react';

import { WAITING } from '../../../components/Button';
import { inputClass } from '../../../components/form';
import { t } from '../../../i18n';
import { columnLabel, displayName, type LabelIndex } from '../../builder/labels';
import { NamePair } from '../../explorer/NamePair';
import type { Choice } from './api';
import { isPhoneColumn, matching } from './fieldPicks';

export const action = 'min-h-11 min-w-11 max-w-full rounded-md px-2 py-2 text-control font-medium text-accent-text hover:bg-panel-2 disabled:opacity-60';
export const row = 'flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-start text-control hover:bg-panel-2';
const pageSize = 20;

type ListProps<T> = {
  items: T[];
  label: string;
  /** The name an admin wrote for an item, which finds it too. */
  written?: (item: T) => string | null;
  children: (item: T) => ReactNode;
  actions?: (filtered: boolean) => ReactNode;
  /** Short items stand two to a line where there is room. */
  short?: boolean;
};

export function SearchList<T extends { name: string }>({ items, label, written, children, actions, short = false }: ListProps<T>) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const start = useRef<HTMLUListElement>(null);
  const matches = matching(items, query, written);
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
        className={inputClass + ' min-w-0'}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setPage(0);
        }}
      />
      {actions?.(query.trim() !== '')}
      {matches.length === 0 && <p role="status" className="text-control text-ink-2">{t('fieldPicker.noMatch')}</p>}
      <ul ref={start} tabIndex={-1} aria-label={label} className={`min-w-0 outline-none ${short ? 'grid gap-x-4 phone:grid-cols-2' : ''}`}>
        {matches.slice(index * pageSize, (index + 1) * pageSize).map((item) => (
          <li key={item.name}>{children(item)}</li>
        ))}
      </ul>
      {pages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-1">
          <button type="button" className={action} disabled={!index} onClick={() => move(index - 1)}>
            {t('fieldPicker.previous')}
          </button>
          <bdi dir="ltr" role="status" className="text-label text-muted">{index + 1} / {pages}</bdi>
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
  names: LabelIndex;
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

export function ColumnList({ table, names, selected, onPick }: ColumnProps) {
  const description = useId();
  const warning = useRef<HTMLParagraphElement>(null);
  const checked = new Set(selected);
  const phone = table.columns.find(isPhoneColumn);
  const whole = selected.length === table.columns.length;
  const written = ({ name }: { name: string }) => columnLabel(names, table.name, name);
  if (!table.columns.length) return <p role="status" className="text-control">{t('fieldPicker.noColumns')}</p>;
  return (
    <SearchList
      items={table.columns}
      label={t('fieldPicker.columns')}
      written={written}
      short
      actions={(filtered) => (
        <>
          {phone && (
            <p id={description} ref={warning} role="status"
              className="scroll-mt-3 text-label text-ink-2 max-phone:scroll-mt-16 max-[320px]:scroll-mt-28">
              <bdi>{phone.name}</bdi> {t(checked.has(phone.name) ? 'fieldPicker.included' : 'fieldPicker.phone')}
            </p>
          )}
          {!filtered && (
            <div className="-mx-2 flex flex-wrap gap-1">
              <button
                type="button"
                className={`${action} ${WAITING} scroll-mb-2`}
                aria-describedby={phone ? description : undefined}
                onFocus={(event) => revealPhoneWarning(event.currentTarget, warning.current)}
                aria-disabled={whole}
                onClick={() => !whole && onPick(table.columns.map(({ name }) => name))}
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
          <p className="text-label text-muted text-pretty">{t('fieldPicker.scope')}</p>
        </>
      )}
    >
      {(column) => (
        <label className={row}>
          <input
            type="checkbox"
            className="size-4.5 shrink-0 accent-accent"
            checked={checked.has(column.name)}
            onChange={(event) => onPick(event.target.checked ? [...selected, column.name] : selected.filter((item) => item !== column.name))}
          />
          <bdi className="min-w-0 wrap-anywhere whitespace-pre-wrap"><NamePair name={displayName(written(column), column.name)} /></bdi>
        </label>
      )}
    </SearchList>
  );
}
