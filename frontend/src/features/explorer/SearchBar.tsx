import { useState, type FormEvent } from 'react';

import { Button } from '../../components/Button';
import { inputClass } from '../../components/form';
import { t } from '../../i18n';
import type { TableState } from './tableState';

interface SearchBarProps {
  columns: string[];
  /** How a column reads in the list; the original name by default. */
  columnText?: (column: string) => string;
  applied: TableState['search'];
  /** Null clears the search. */
  onSearch: (search: TableState['search']) => void;
}

/** One column and the text to look for in it. Nothing is sent until the search button or Enter. */
export function SearchBar({ columns, columnText = (column) => column, applied, onSearch }: SearchBarProps) {
  const [column, setColumn] = useState(applied?.column ?? columns[0] ?? '');
  const [text, setText] = useState(applied?.text ?? '');

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSearch(text === '' || column === '' ? null : { column, text });
  }

  return (
    <form role="search" onSubmit={submit} className="flex flex-wrap items-center gap-2 max-phone:*:min-h-11 max-phone:*:scroll-mt-topbar">
      <select
        value={column}
        onChange={(event) => setColumn(event.target.value)}
        aria-label={t('explorer.search_column')}
        className={`${inputClass} min-w-0 max-w-48 max-phone:max-w-none`}
      >
        {columns.map((name) => (
          <option key={name} value={name}>
            {columnText(name)}
          </option>
        ))}
      </select>
      <input
        type="search"
        value={text}
        onChange={(event) => setText(event.target.value)}
        aria-label={t('explorer.search_text')}
        placeholder={t('explorer.search_text')}
        className={`${inputClass} min-w-0 max-w-xs flex-1 max-phone:max-w-none max-phone:basis-40`}
      />
      <Button type="submit" variant="primary" className="max-phone:grow max-phone:basis-20">
        {t('explorer.search')}
      </Button>
      {applied !== null && <Button onClick={() => onSearch(null)}>{t('explorer.clear_search')}</Button>}
    </form>
  );
}
