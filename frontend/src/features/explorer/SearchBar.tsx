import { useState, type FormEvent } from 'react';

import { Button } from '../../components/Button';
import { inputClass } from '../../components/form';
import { t } from '../../i18n';
import type { TableState } from './tableState';

interface SearchBarProps {
  columns: string[];
  applied: TableState['search'];
  /** Null clears the search. */
  onSearch: (search: TableState['search']) => void;
}

/** One column and the text to look for in it. Nothing is sent until the search button or Enter. */
export function SearchBar({ columns, applied, onSearch }: SearchBarProps) {
  const [column, setColumn] = useState(applied?.column ?? columns[0] ?? '');
  const [text, setText] = useState(applied?.text ?? '');

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSearch(text === '' || column === '' ? null : { column, text });
  }

  return (
    <form role="search" onSubmit={submit} className="flex flex-wrap items-center gap-2">
      <select
        value={column}
        onChange={(event) => setColumn(event.target.value)}
        aria-label={t('explorer.search_column')}
        className="max-w-48 rounded border border-border bg-surface-raised px-2 py-1"
      >
        {columns.map((name) => (
          <option key={name} value={name}>
            {name}
          </option>
        ))}
      </select>
      <input
        type="search"
        value={text}
        onChange={(event) => setText(event.target.value)}
        aria-label={t('explorer.search_text')}
        placeholder={t('explorer.search_text')}
        className={`${inputClass} max-w-xs flex-1`}
      />
      <Button type="submit" variant="primary">
        {t('explorer.search')}
      </Button>
      {applied !== null && <Button onClick={() => onSearch(null)}>{t('explorer.clear_search')}</Button>}
    </form>
  );
}
