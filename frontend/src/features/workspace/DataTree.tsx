import { useState } from 'react';
import { Link } from 'react-router';

import type { SchemaTable, WorkspaceProject } from '../../api/types';
import { Button } from '../../components/Button';
import { Skeleton } from '../../components/Skeleton';
import { plural, t } from '../../i18n';
import { formatNumber } from '../dashboards/charts/format';
import { useBuilderSchema } from '../builder/useBuilderData';
import { filterTables } from '../explorer/schema';
import type { RoutePlace } from './currentProject';
import { FilterField } from './FilterField';
import { Monogram } from './Monogram';
import { countClass, groupHeadClass, leafItemClass } from './navStyles';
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
function OpenTables({ projectId, openTable }: { projectId: number; openTable: string }) {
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

/** A database is a link to its page; its tables hang under it only while one of them is open. */
function DatabaseRow({ project, place }: { project: WorkspaceProject; place: RoutePlace }) {
  const here = place.projectId === project.id;
  const openTable = here ? place.table : null;
  // Asked for only while a table is open; the schema cache serves the rest.
  const count = useBuilderSchema(project.id, openTable !== null).data?.tables.length;
  return (
    <li>
      <Link to={`/data/${String(project.id)}`} aria-current={here && openTable === null ? 'page' : undefined} className={leafItemClass}>
        <Monogram name={project.name} />
        <span className="min-w-0 flex-1 truncate">{project.name}</span>
        {count !== undefined && (
          <span className={countClass} aria-label={plural('data.tables_count', count, formatNumber(count))}>
            {count}
          </span>
        )}
      </Link>
      {openTable !== null && <OpenTables projectId={project.id} openTable={openTable} />}
    </li>
  );
}

/** "البيانات": the databases the person may browse. */
export function DataTree({ projects, place }: { projects: readonly WorkspaceProject[]; place: RoutePlace }) {
  return (
    <section aria-label={t('tree.databases')}>
      <div className={groupHeadClass}>
        <h2>{t('tree.databases')}</h2>
      </div>
      <ul>
        {projects.map((project) => (
          <DatabaseRow key={project.id} project={project} place={place} />
        ))}
      </ul>
    </section>
  );
}
