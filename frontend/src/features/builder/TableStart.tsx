import { useEffect, useRef, useState, type ReactNode } from 'react';

import type { Layout, SchemaTable } from '../../api/types';
import { Button } from '../../components/Button';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { formatNumber } from '../dashboards/charts/format';
import { useBoardLayout } from '../dashboards/useBoardLayout';
import { useBuilderEnv } from './BuilderContext';
import { withTable } from './defOps';
import { columnLabel, displayName, tableLabel, type LabelIndex } from './labels';
import { NoMatches, SearchField } from './Options';
import { starters } from './starters';
import { FromQuestion } from './TablePanel';
import { NameView } from './ui';

const SHOWN_COLUMNS = 6;

// Seamed: the rows share one frame and one-pixel seams. Spaced: each row is a card of its own, 12px apart.
const SHAPES: Record<Layout, { list: string; row: string }> = {
  seamed: { list: 'overflow-hidden rounded-sheet bg-panel divide-y divide-seam', row: '' },
  spaced: { list: 'flex flex-col gap-3', row: 'rounded-sheet bg-panel' },
};

export interface StartRow {
  table: SchemaTable;
  named: boolean;
  /** Up to six column names, those the search matched first. */
  columns: string[];
  more: number;
}

/** The tables the search matches by any name of the table or its columns: named tables first, then the larger ones. */
export function startRows(tables: readonly SchemaTable[], labels: LabelIndex, text: string): StartRow[] {
  const needle = text.trim().toLocaleLowerCase();
  const has = (value: string | null) => value !== null && value.toLocaleLowerCase().includes(needle);
  const rows: StartRow[] = [];
  for (const table of tables) {
    const hit = (name: string) => needle !== '' && (has(name) || has(columnLabel(labels, table.name, name)));
    const names = table.columns.map((column) => column.name);
    const label = tableLabel(labels, table.name);
    if (needle !== '' && !has(table.name) && !has(label) && !names.some(hit)) continue;
    const ordered = [...names.filter(hit), ...names.filter((name) => !hit(name))];
    rows.push({
      table,
      named: label !== null,
      columns: ordered.slice(0, SHOWN_COLUMNS).map((name) => columnLabel(labels, table.name, name) ?? name),
      more: Math.max(0, names.length - SHOWN_COLUMNS),
    });
  }
  return rows.sort((a, b) => Number(b.named) - Number(a.named) || (b.table.approx_rows ?? -1) - (a.table.approx_rows ?? -1));
}

/** A named table gets two lines; a table known only by its own name stays one calm line where it fits. */
function TableRow({ row: { table, named, columns, more }, shape, onPick }: { row: StartRow; shape: Layout; onPick: (table: string) => void }) {
  const { labels } = useBuilderEnv();
  return (
    <button
      type="button"
      onClick={() => onPick(table.name)}
      className={`grid w-full grid-cols-[auto_minmax(0,1fr)_auto] content-center items-center gap-x-3 px-4 py-2 text-start hover:bg-panel-2 focus-visible:outline-offset-[-2px] ${named ? 'min-h-18' : 'min-h-12'} ${SHAPES[shape].row}`}
    >
      <Icon name="table" size={18} className="text-muted" />
      <span className={`flex min-w-0 gap-x-3 ${named ? 'flex-col items-start' : 'flex-wrap items-baseline max-phone:flex-col max-phone:items-start'}`}>
        <span className={named ? 'text-body font-semibold' : 'text-control'}>
          <NameView name={displayName(tableLabel(labels, table.name), table.name)} />
        </span>
        <span className="text-label text-muted wrap-anywhere">
          {columns.map((name, index) => (
            <span key={name + String(index)}>
              {index > 0 && ' · '}
              <bdi>{name}</bdi>
            </span>
          ))}
          {more > 0 && <span> · {t('shelf.more_columns').replace('{count}', String(more))}</span>}
          {table.columns.length === 0 && t('shelf.no_columns')}
        </span>
      </span>
      <span className="text-label whitespace-nowrap text-muted max-phone:col-start-2">
        {table.approx_rows === null ? t('builder.view') : `≈ ${formatNumber(table.approx_rows)} ${t('builder.limit_rows')}`}
      </span>
    </button>
  );
}

const FIRST_ROWS = 8;

/** A long list opens on its first rows and a named button for the rest; the search always reads every table. */
function TableRows({ rows, shape, onPick, total }: { rows: StartRow[]; shape: Layout; onPick: (table: string) => void; total: number | null }) {
  const [all, setAll] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const cut = total !== null && !all && rows.length > FIRST_ROWS;
  // The button leaves with the press, so focus goes to the first row it brought.
  useEffect(() => {
    if (all) list.current?.querySelectorAll('button')[FIRST_ROWS]?.focus();
  }, [all]);
  return (
    <>
      <div ref={list} className={SHAPES[shape].list}>
        {(cut ? rows.slice(0, FIRST_ROWS) : rows).map((row) => (
          <TableRow key={row.table.name} row={row} shape={shape} onPick={onPick} />
        ))}
      </div>
      {cut && (
        <Button onClick={() => setAll(true)} className="self-start max-phone:h-11">
          <Icon name="chevronDown" size={16} />
          {t('shelf.all_tables').replace('{count}', String(total))}
        </Button>
      )}
    </>
  );
}

function Ready({ shape }: { shape: Layout }) {
  const { schema, labels, onDef } = useBuilderEnv();
  const choices = starters(schema).slice(0, 4);
  if (choices.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-control font-semibold">{t('builder.starters')}</h3>
      <div className={SHAPES[shape].list}>
        {choices.map(({ def, source, field, sum }) => (
          <button
            key={JSON.stringify(def)}
            type="button"
            onClick={() => onDef?.(def)}
            className={`flex min-h-12 w-full items-center gap-3 px-4 py-1.5 text-start hover:bg-panel-2 focus-visible:outline-offset-[-2px] ${SHAPES[shape].row}`}
          >
            <Icon name={sum ? 'line' : def.joins.length ? 'link' : 'table'} size={16} className="text-accent-text" />
            <span className="min-w-0 flex-1">
              <span className="block text-control">{t(sum ? 'builder.starter_sum' : 'builder.starter_count').replace('{field}', columnLabel(labels, source, field) ?? field)}</span>
              <span className="block text-label text-muted">{t('builder.starter_for').replace('{table}', tableLabel(labels, def.table) ?? def.table)}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** The ways to start that are not a table. */
function OtherStarts({ shape, onSql }: { shape: Layout; onSql: (() => void) | undefined }) {
  return (
    <>
      <Ready shape={shape} />
      <div className="flex items-center gap-2 [&>div]:mt-0">
        <FromQuestion label={t('shelf.saved')} />
        {onSql && (
          <Button onClick={onSql} className="max-phone:h-11">
            <Icon name="sql" size={16} />
            {t('shelf.sql')}
          </Button>
        )}
      </div>
    </>
  );
}

// From 1100px the other ways stand beside the tables. The order in the page stays the order a phone reads:
// search and named tables, the other ways, then the rest.
const WIDE = 'min-[1100px]:max-w-5xl min-[1100px]:grid-cols-[minmax(0,1fr)_20rem] min-[1100px]:grid-rows-[auto_auto_1fr]';
const SIDE = 'flex flex-col gap-3 min-[1100px]:col-start-2 min-[1100px]:row-span-2 min-[1100px]:row-start-2';

/** "من أي جدول تبدأ؟": the tables with their columns, and the other ways to start. `head` holds the database select. */
export function TableStart({ onSql, head }: { onSql: (() => void) | undefined; head?: ReactNode }): ReactNode {
  const shape = useBoardLayout();
  const { schema, labels, def, onDef } = useBuilderEnv();
  const [text, setText] = useState('');
  const rows = startRows(schema.tables, labels, text);
  const searching = text.trim() !== '';
  const pick = (table: string) => onDef?.(withTable(def, table));
  const named = rows.filter((row) => row.named);
  const rest = rows.filter((row) => !row.named);
  const total = searching ? null : schema.tables.length;
  // With no named table the list has nothing to come after: it leads, cut short.
  const lead = named.length > 0 ? named : rest;
  const others = named.length > 0 ? rest : [];
  return (
    <section data-shape={shape} className={`mx-auto grid w-full max-w-3xl grid-cols-[minmax(0,1fr)] content-start gap-x-6 gap-y-4 px-4 py-5 max-phone:py-4 ${WIDE}`}>
      <div className="col-span-full flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-board-title font-bold max-phone:text-headline">{t('shelf.start_title')}</h2>
        {head}
      </div>
      <div role="group" aria-label={t('builder.pick_table')} className="flex min-w-0 flex-col gap-4">
        {schema.tables.length === 0 ? (
          <p className="py-6 text-body text-muted">{t('shelf.no_tables')}</p>
        ) : (
          <div
            className="-mx-3 [&>label]:h-12 [&>label]:border-seam-strong [&>label]:bg-panel"
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
              event.preventDefault();
              if (rows.length === 1 && rows[0]) pick(rows[0].table.name);
            }}
          >
            <SearchField value={text} onChange={setText} label={t('shelf.start_search')} />
          </div>
        )}
        {schema.tables.length > 0 && rows.length === 0 && <NoMatches />}
        {lead.length > 0 && <TableRows key={String(searching)} rows={lead} shape={shape} onPick={pick} total={named.length > 0 ? null : total} />}
      </div>
      {!searching && (
        <div className={SIDE}>
          <OtherStarts shape={shape} onSql={onSql} />
        </div>
      )}
      {others.length > 0 && (
        <div className="flex min-w-0 flex-col gap-2 min-[1100px]:col-start-1">
          <h3 className="text-control font-medium text-muted">{t('shelf.other_tables')}</h3>
          <TableRows key={String(searching)} rows={others} shape={shape} onPick={pick} total={total} />
        </div>
      )}
    </section>
  );
}
