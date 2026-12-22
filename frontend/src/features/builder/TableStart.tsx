import { useState, type ReactNode } from 'react';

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
  seamed: { list: 'overflow-hidden rounded-md border border-seam bg-panel divide-y divide-seam', row: '' },
  spaced: { list: 'flex flex-col gap-3', row: 'rounded-sheet border border-seam bg-panel' },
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

function TableRows({ rows, shape, onPick }: { rows: StartRow[]; shape: Layout; onPick: (table: string) => void }) {
  return (
    <div className={SHAPES[shape].list}>
      {rows.map((row) => (
        <TableRow key={row.table.name} row={row} shape={shape} onPick={onPick} />
      ))}
    </div>
  );
}

function Tables({ shape }: { shape: Layout }) {
  const { schema, labels, def, onDef } = useBuilderEnv();
  const [text, setText] = useState('');
  const rows = startRows(schema.tables, labels, text);
  const pick = (table: string) => onDef?.(withTable(def, table));
  const named = rows.filter((row) => row.named);
  const rest = rows.filter((row) => !row.named);
  if (schema.tables.length === 0) return <p className="py-6 text-body text-muted">{t('shelf.no_tables')}</p>;
  return (
    <>
      <div
        className="-mx-3 [&>label]:h-12"
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
          event.preventDefault();
          if (rows.length === 1 && rows[0]) pick(rows[0].table.name);
        }}
      >
        <SearchField value={text} onChange={setText} label={t('shelf.start_search')} />
      </div>
      <div role="group" aria-label={t('builder.pick_table')} className="flex flex-col gap-5">
        {rows.length === 0 && <NoMatches />}
        {named.length > 0 && <TableRows rows={named} shape={shape} onPick={pick} />}
        {rest.length > 0 && (
          <div className="flex flex-col gap-2">
            {named.length > 0 && <h3 className="text-control font-medium text-muted">{t('shelf.other_tables')}</h3>}
            <TableRows rows={rest} shape={shape} onPick={pick} />
          </div>
        )}
      </div>
    </>
  );
}

function Ready({ shape }: { shape: Layout }) {
  const { schema, labels, onDef } = useBuilderEnv();
  const choices = starters(schema);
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
            className={`flex min-h-12 w-full flex-wrap items-center gap-x-3 px-4 py-2 text-start text-control hover:bg-panel-2 focus-visible:outline-offset-[-2px] ${SHAPES[shape].row}`}
          >
            <Icon name={sum ? 'line' : def.joins.length ? 'link' : 'table'} size={16} className="text-accent-text" />
            <span>{t(sum ? 'builder.starter_sum' : 'builder.starter_count').replace('{field}', columnLabel(labels, source, field) ?? field)}</span>
            <span className="ms-auto text-label text-muted">{t('builder.starter_for').replace('{table}', tableLabel(labels, def.table) ?? def.table)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** "من أي جدول تبدأ؟": the tables with their columns, then the other ways to start. `head` holds the database select. */
export function TableStart({ onSql, head }: { onSql: (() => void) | undefined; head?: ReactNode }): ReactNode {
  const shape = useBoardLayout();
  return (
    <section data-shape={shape} className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-6 max-phone:py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-headline font-semibold">{t('shelf.start_title')}</h2>
        {head}
      </div>
      <Tables shape={shape} />
      <Ready shape={shape} />
      <div className="flex flex-wrap items-center gap-2 [&>div]:mt-0">
        <FromQuestion />
        {onSql && (
          <Button onClick={onSql} className="max-phone:h-11">
            <Icon name="sql" size={16} />
            {t('builder.write_sql')}
          </Button>
        )}
      </div>
    </section>
  );
}
