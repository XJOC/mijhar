import { useCallback, useState } from 'react';

import { apiSend } from '../../api/client';
import type { TableColumnRef } from '../../api/builder';
import type { QueryResult } from '../../api/types';
import { textProblem } from './fieldProblems';
import { valueSuggestionQuestion, valueSuggestionSql } from './previewSql';
import { rememberValues } from './valueCache';

export interface ValueSuggestions {
  /** The values already read for this column, or undefined before the person asked. */
  cached: (column: TableColumnRef) => string[] | undefined;
  /** The column being read, or the one whose last read failed. */
  status: { key: string; state: 'loading' | 'failed' } | null;
  /** Asks the database for the column's distinct values. Only when a person presses "القيم الموجودة". */
  load: (column: TableColumnRef) => void;
}

export function suggestionKey(projectId: number, column: TableColumnRef): string {
  return `${String(projectId)}|${column.table}|${column.name}`;
}

/** The first column of the rows as the texts a condition can hold; a value the contract refuses is left out. */
export function valuesOf(result: QueryResult): string[] {
  const texts = result.rows.flatMap((row) => (row[0] === null || row[0] === undefined ? [] : [String(row[0])]));
  return texts.filter((text) => textProblem('value', text) === null);
}

/**
 * "القيم الموجودة" (PROJECT_PLAN section 8): one query per ask, 200 values at most, through `preview-sql`. The
 * editor keeps the lists of the last 20 columns; nothing is read until a person asks. Whoever writes no SQL asks
 * with a question, which the server writes.
 */
export function useValueSuggestions(projectId: number, writesSql: boolean): ValueSuggestions {
  const [cache, setCache] = useState<Map<string, string[]>>(new Map());
  const [status, setStatus] = useState<ValueSuggestions['status']>(null);
  const load = useCallback(
    (column: TableColumnRef) => {
      const key = suggestionKey(projectId, column);
      setStatus({ key, state: 'loading' });
      apiSend<QueryResult>('POST', `/projects/${String(projectId)}/preview-sql`, {
        ...(writesSql ? { sql: valueSuggestionSql(column) } : { builder: valueSuggestionQuestion(column) }),
        filters: [],
        values: {},
      })
        .then((result) => {
          setCache((old) => rememberValues(old, key, result === null ? [] : valuesOf(result)));
          setStatus(null);
        })
        .catch(() => setStatus({ key, state: 'failed' }));
    },
    [projectId, writesSql],
  );
  return { cached: (column) => cache.get(suggestionKey(projectId, column)), status, load };
}
