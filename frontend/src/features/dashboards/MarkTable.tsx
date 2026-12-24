import { useCallback, useContext, useRef } from 'react';

import type { Cell, DashboardFilter, QueryResult, TableColumn } from '../../api/types';
import { CellText, DataTable } from '../../components/DataTable';
import { displayedCell } from '../../components/tableColumns';
import { t } from '../../i18n';
import { drillTarget, moveMarkFocus, isLit, pointOf } from './drill';
import { CardContext, cardRows, DrillContext, hintKey } from './drillContext';
import { fill } from './drill';

const NO_FILTERS: readonly DashboardFilter[] = [];

interface MarkTableProps {
  result: QueryResult;
  money: readonly string[];
  columns?: readonly TableColumn[] | undefined;
  /** The card's category column, when it sets one: its cells can open rows even if no filter has its name. */
  category: string | null;
}

/**
 * A table card: a cell of a column that has a filter's name filters the
 * dashboard by its value, and the other cells stay plain text. Only the
 * columns and rows in the table's window exist, so the one tab stop is kept
 * on the DOM, where it survives rows scrolling in and out.
 */
export function MarkTable({ result, money, category, columns }: MarkTableProps) {
  const drill = useContext(DrillContext);
  const card = useContext(CardContext);
  const { applied, pick } = drill;
  const filters = card.off ? NO_FILTERS : drill.filters;
  const rows = cardRows(card);
  const stop = useRef<HTMLElement | null>(null);
  // A table has no category column of its own: the columns a filter is named after, and the card's x when it sets one, open rows.
  const opensRows = (column: string) => rows && (column === category || filters.some((filter) => filter.name === column));
  const connected = result.columns.some((column) => opensRows(column) || filters.some((filter) => filter.name === column));

  const claim = useCallback((element: HTMLElement, lit: boolean) => {
    const current = stop.current;
    if (lit || current === null || !current.isConnected) {
      if (current !== null && current !== element) {
        current.tabIndex = -1;
      }
      stop.current = element;
    }
    element.tabIndex = stop.current === element ? 0 : -1;
  }, []);

  if (!connected) {
    return <DataTable result={result} columns={columns} money={money} variant="card" />;
  }

  const labels = new Map(columns?.map((option) => [option.name, option]));
  function renderCell(column: string, cell: Cell, raw: boolean) {
    const target = drillTarget(column, cell, filters, opensRows(column));
    const text = displayedCell(labels.get(column), cell) ?? <CellText cell={cell} raw={raw} money={money.includes(column)} words />;
    if (target === null || card.id === null) {
      return text;
    }
    const lit = isLit(target, applied);
    const cardId = card.id;
    return (
      <button
        type="button"
        data-mark
        data-value={target.value}
        ref={(element) => {
          if (element !== null) {
            claim(element, lit);
          }
        }}
        title={fill(t(hintKey(target, applied)), { value: target.value })}
        aria-haspopup={target.filter !== null && target.rows ? 'menu' : undefined}
        aria-current={lit ? 'true' : undefined}
        onFocus={(event) => claim(event.currentTarget, true)}
        onClick={(event) =>
          pick({ target, source: card.title, cardId, point: pointOf(event.nativeEvent, event.currentTarget), figure: null, returnTo: event.currentTarget })
        }
        className={`max-w-full cursor-pointer truncate rounded-sm px-1 underline decoration-dotted underline-offset-4 transition-colors duration-150 ease-standard hover:bg-panel-2 max-phone:min-h-11 ${lit ? 'font-semibold ring-1 ring-accent ring-inset' : ''}`}
      >
        {text}
      </button>
    );
  }

  return (
    <div onKeyDown={(event) => moveMarkFocus(event, 'grid')} className="flex min-h-0 flex-1 flex-col">
      <DataTable result={result} columns={columns} money={money} variant="card" renderCell={renderCell} />
    </div>
  );
}
