import { useCallback, useContext, useRef } from 'react';

import type { Cell, QueryResult } from '../../api/types';
import { CellText, DataTable } from '../../components/DataTable';
import { t } from '../../i18n';
import { drillTarget, fill, isChosen, isLit, moveMarkFocus, pointOf } from './drill';
import { DrillContext, SourceContext } from './drillContext';

interface MarkTableProps {
  result: QueryResult;
  money: readonly string[];
}

/**
 * A table card: a cell of a column that has a filter's name filters the
 * dashboard by its value, and the other cells stay plain text. Only the
 * columns and rows in the table's window exist, so the one tab stop is kept
 * on the DOM, where it survives rows scrolling in and out.
 */
export function MarkTable({ result, money }: MarkTableProps) {
  const { filters, applied, pick } = useContext(DrillContext);
  const source = useContext(SourceContext);
  const stop = useRef<HTMLElement | null>(null);
  const connected = result.columns.some((column) => filters.some((filter) => filter.name === column));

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
    return <DataTable result={result} money={money} variant="card" />;
  }

  function renderCell(column: string, cell: Cell, raw: boolean) {
    const target = drillTarget(column, cell, filters);
    const text = <CellText cell={cell} raw={raw} money={money.includes(column)} />;
    if (target === null) {
      return text;
    }
    const lit = isLit(target, applied);
    return (
      <button
        type="button"
        data-mark
        ref={(element) => {
          if (element !== null) {
            claim(element, lit);
          }
        }}
        title={fill(t(isChosen(target, applied) ? 'drill.hint_remove' : 'drill.hint_filter'), { value: target.value })}
        aria-current={lit ? 'true' : undefined}
        onFocus={(event) => claim(event.currentTarget, true)}
        onClick={(event) =>
          pick({ target, source, point: pointOf(event.nativeEvent, event.currentTarget), figure: null, returnTo: event.currentTarget })
        }
        className={`max-w-full cursor-pointer truncate rounded-sm px-1 underline decoration-dotted underline-offset-4 transition-colors duration-150 ease-standard hover:bg-panel-2 max-phone:min-h-11 ${lit ? 'font-semibold ring-1 ring-accent ring-inset' : ''}`}
      >
        {text}
      </button>
    );
  }

  return (
    <div onKeyDown={(event) => moveMarkFocus(event, 'grid')} className="flex min-h-0 flex-1 flex-col">
      <DataTable result={result} money={money} variant="card" renderCell={renderCell} />
    </div>
  );
}
