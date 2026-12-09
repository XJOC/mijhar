import { useState } from 'react';
import { Link } from 'react-router';

import type { SchemaTable } from '../../api/types';
import { Button } from '../../components/Button';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { formatNumber } from '../dashboards/charts/format';
import { useBuilderSchema } from '../builder/useBuilderData';
import { filterTables } from '../explorer/schema';
import { FilterField } from './FilterField';
import { countClass, leafItemClass } from './navStyles';
import { Branch, Branches } from './TreeRows';
import { FILTER_TABLES_OVER, traces } from './treeModel';

/** Tables by name, as the sidebar and the database page list them. */
export function byName(tables: readonly SchemaTable[]): SchemaTable[] {
  return [...tables].sort((a, b) => a.name.localeCompare(b.name));
}

function TableLink({ projectId, table, current }: { projectId: number; table: SchemaTable; current: boolean }) {
  return (
    <Link
      to={`/data/${String(projectId)}/${encodeURIComponent(table.name)}`}
      aria-current={current ? 'page' : undefined}
      className={leafItemClass}
    >
      <span className="min-w-0 flex-1">
        {/* A table name reads left to right and loses its end when cut. */}
        <bdi dir="ltr" className="inline-block max-w-full truncate align-bottom font-mono text-figure">
          {table.name}
        </bdi>
      </span>
      {table.approx_rows !== null && <span className={countClass}>{formatNumber(table.approx_rows)}</span>}
    </Link>
  );
}

function Tables({ projectId, tables, openTable }: { projectId: number; tables: readonly SchemaTable[]; openTable: string | null }) {
  const marks = traces(tables.length, tables.findIndex((table) => table.name === openTable));
  return (
    <Branches>
      {tables.map((table, index) => (
        <Branch key={table.name} trace={marks[index] ?? 'none'}>
          <TableLink projectId={projectId} table={table} current={table.name === openTable} />
        </Branch>
      ))}
    </Branches>
  );
}

/** The tables of the database holding the open table, from the schema the table page already asked for. */
export function OpenTables({ projectId, openTable }: { projectId: number; openTable: string }) {
  const schema = useBuilderSchema(projectId, true);
  const [text, setText] = useState('');
  if (schema.isPending) {
    return (
      <div className="px-2.5 py-2">
        <Skeleton lines={3} />
      </div>
    );
  }
  if (schema.isError) {
    return (
      <div role="alert" className="flex flex-col items-start gap-2 px-2.5 py-2 text-label text-muted">
        {t('tree.tables_failed')}
        <Button onClick={() => void schema.refetch()}>{t('action.retry')}</Button>
      </div>
    );
  }
  const all = schema.data.tables;
  const tables = byName(filterTables(all, text));
  return (
    <>
      {all.length > FILTER_TABLES_OVER && <FilterField label={t('data.filter_tables')} value={text} onChange={setText} />}
      {tables.length === 0 ? (
        <p className="px-2.5 py-2 text-label text-muted">{t(text.trim() === '' ? 'explorer.no_tables' : 'tree.no_match')}</p>
      ) : (
        <Tables projectId={projectId} tables={tables} openTable={openTable} />
      )}
    </>
  );
}
