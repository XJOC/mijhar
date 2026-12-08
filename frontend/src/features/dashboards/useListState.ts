import { useMemo, useState, type KeyboardEvent } from 'react';

import { t } from '../../i18n';
import type { ValueList } from './valueList';
import { buildRows, cursorAfterKey } from './listRows';
import { changeCount, goneValues, pickOne, toggleValue } from './valueSelection';

/** A list this short needs no search; its rows are all in view. */
export const SEARCH_FROM = 9;

function initialCursor(list: ValueList, multiple: boolean, applied: readonly string[]): number {
  if (list.options.length >= SEARCH_FROM) {
    return -1;
  }
  const at = list.options.findIndex((option) => option.value === applied[0]);
  // A single choice's first row is "all", so every option sits one row down.
  return at < 0 ? 0 : at + (multiple ? 0 : 1);
}

/**
 * The search and the row the keyboard is on. No row is active until the
 * viewer types or presses an arrow, except in a short list, where the chosen
 * row takes the keyboard at once.
 */
function useListSearch(list: ValueList, multiple: boolean, applied: readonly string[]) {
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(() => initialCursor(list, multiple, applied));
  const { rows, total } = useMemo(
    () => buildRows(list.options, query, { multiple, allLabel: t('filters.all') }),
    [list.options, query, multiple],
  );
  return {
    query,
    rows,
    total,
    // Typing makes the first match active; clearing the search leaves no row active.
    setQuery: (next: string) => {
      setQuery(next);
      setCursor(next.trim() === '' ? -1 : 0);
    },
    active: rows.length === 0 ? -1 : Math.min(cursor, rows.length - 1),
    setCursor,
  };
}

interface ListStateInput {
  list: ValueList;
  multiple: boolean;
  applied: readonly string[];
  /** Hands the chosen values on and closes the panel. */
  onApply: (values: string[]) => void;
}

/**
 * The panel's working state: the draft of a multiple choice (nothing is
 * applied until "تطبيق"), the search, and the keyboard.
 */
export function useListState({ list, multiple, applied, onApply }: ListStateInput) {
  const [draft, setDraft] = useState<string[]>([...applied]);
  const search = useListSearch(list, multiple, applied);
  const { rows, active } = search;
  const typed = search.query.trim();
  const canUseTyped = list.truncated && !list.labelled && rows.length === 0 && typed !== '';

  function choose(index: number) {
    const row = rows[index];
    if (row === undefined) {
      return;
    }
    search.setCursor(index);
    if (multiple) {
      setDraft((current) => toggleValue(list.options, current, row.value));
    } else {
      onApply(pickOne(row.value));
    }
  }

  function applyTyped() {
    if (multiple) {
      setDraft((current) => toggleValue(list.options, current.filter((value) => value !== typed), typed));
      search.setQuery('');
    } else {
      onApply([typed]);
    }
  }

  function onKeyDown(event: KeyboardEvent) {
    const moved = cursorAfterKey(event.key, active, rows.length);
    if (moved !== null) {
      event.preventDefault();
      search.setCursor(moved);
    } else if (event.key === 'Enter') {
      // The panel sits inside the filter bar's form, so Enter must not submit it.
      event.preventDefault();
      if (active >= 0) {
        choose(active);
      } else if (canUseTyped) {
        applyTyped();
      }
    }
  }

  return {
    ...search,
    draft,
    setDraft,
    choose,
    applyTyped,
    onKeyDown,
    changes: changeCount(draft, applied),
    gone: new Set(goneValues(draft, list.options, list.truncated)),
  };
}

export type ListState = ReturnType<typeof useListState>;
