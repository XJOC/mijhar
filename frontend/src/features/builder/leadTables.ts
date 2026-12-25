/* Which of a database's tables a list opens on, and the way to the rest. */
import { useEffect, useRef, useState } from 'react';

import type { SchemaTable } from '../../api/types';

const FIRST_ROWS = 8;

export interface KnownTable {
  table: SchemaTable;
  /** The admin gave it a name. */
  named: boolean;
}

// A view has no count: it comes after the tables known to hold rows, and before those known to hold none.
const size = ({ table }: KnownTable) => table.approx_rows ?? 0.5;

/** Named tables first, then the larger ones. */
export function leadOrder(a: KnownTable, b: KnownTable): number {
  return Number(b.named) - Number(a.named) || size(b) - size(a);
}

/**
 * How many of the rows show before "كل الجداول": every named table, then others that hold something. Empty ones nobody
 * named are the logs and leftovers of a system, so they wait for the button unless there is nothing else.
 */
export function leadCount(rows: readonly KnownTable[]): number {
  const named = rows.filter((row) => row.named).length;
  const filled = rows.filter((row) => !row.named && row.table.approx_rows !== 0).length;
  return named + Math.min(filled, Math.max(0, FIRST_ROWS - named)) || Math.min(FIRST_ROWS, rows.length);
}

/** The rest of a list, behind a button that leaves with the press: focus goes to the first row it brought. */
export function useRestOfTables() {
  const [from, setFrom] = useState<number | null>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (from !== null) list.current?.querySelectorAll('button')[from]?.focus();
  }, [from]);
  return { list, open: from !== null, show: setFrom };
}
