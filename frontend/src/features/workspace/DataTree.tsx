import { useState } from 'react';
import { Link } from 'react-router';

import type { SchemaTable, WorkspaceProject } from '../../api/types';
import { Button } from '../../components/Button';
import { Skeleton } from '../../components/Skeleton';
import { plural, t } from '../../i18n';
import { formatNumber } from '../dashboards/charts/format';
import { useBuilderSchema } from '../builder/useBuilderData';
import { filterTables } from '../explorer/schema';
import { FilterField } from './FilterField';
import { Monogram } from './Monogram';
import { countClass, groupHeadClass, groupLinkClass, leafItemClass } from './navStyles';
import { Branch, Branches, ContainerRow } from './TreeRows';
import { projectKey, traces, FILTER_TABLES_OVER } from './treeModel';
import { useOpen } from './useOpen';

/** Tables by name, as the data column and the database page list them. */
export function byName(tables: readonly SchemaTable[]): SchemaTable[] {
  return [...tables].sort((a, b) => a.name.localeCompare(b.name));
}

interface Place {
  projectId: number | null;
  table: string | null;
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

interface TablesProps {
  projectId: number;
  tables: readonly SchemaTable[];
  place: Place;
  /** Under a database row the tables hang on its guide line; a lone database lists them plain. */
  hung: boolean;
}

function Tables({ projectId, tables, place, hung }: TablesProps) {
  const link = (table: SchemaTable) => (
    <TableLink projectId={projectId} table={table} current={place.projectId === projectId && place.table === table.name} />
  );
  if (!hung) {
    return (
      <ul>
        {tables.map((table) => (
          <li key={table.name}>{link(table)}</li>
        ))}
      </ul>
    );
  }
  const onIndex = place.projectId === projectId ? tables.findIndex((table) => table.name === place.table) : -1;
  const marks = traces(tables.length, onIndex);
  return (
    <Branches>
      {tables.map((table, index) => (
        <Branch key={table.name} trace={marks[index] ?? 'none'}>
          {link(table)}
        </Branch>
      ))}
    </Branches>
  );
}

/** The tables of one database, asked for only once the database is open (the schema cache serves the rest). */
function TablesOf({ project, place, filter, hung }: { project: WorkspaceProject; place: Place; filter: string; hung: boolean }) {
  const schema = useBuilderSchema(project.id, true);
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
  const tables = byName(filterTables(schema.data.tables, filter));
  if (tables.length === 0) {
    return <p className="px-2.5 py-2 text-label text-muted">{t(filter.trim() === '' ? 'explorer.no_tables' : 'tree.no_match')}</p>;
  }
  return <Tables projectId={project.id} tables={tables} place={place} hung={hung} />;
}

/** A database row: monogram, name and, once its tables have been read, how many. */
function DatabaseRow({ project, place, filter, expanded, onToggle }: { project: WorkspaceProject; place: Place; filter: string; expanded: boolean; onToggle: () => void }) {
  // Read when open, and served from the cache when the data map already did.
  const schema = useBuilderSchema(project.id, expanded);
  const count = schema.data?.tables.length;
  return (
    <li>
      <ContainerRow open={expanded} onToggle={onToggle}>
        <Monogram name={project.name} />
        <span className="min-w-0 flex-1 truncate">{project.name}</span>
        {count !== undefined && (
          <span className={countClass} aria-label={plural('data.tables_count', count, formatNumber(count))}>
            {count}
          </span>
        )}
      </ContainerRow>
      {expanded && <TablesOf project={project} place={place} filter={filter} hung />}
    </li>
  );
}

/**
 * The databases the person may browse, and the tables of the one they are in.
 * With one database its tables sit under its name as a plain list. Past twelve
 * tables in the current database a filter field heads the column.
 */
export function DataTree({ projects, place }: { projects: readonly WorkspaceProject[]; place: Place }) {
  const [text, setText] = useState('');
  const only = projects.length === 1 ? projects[0] : undefined;
  const current = place.projectId ?? only?.id ?? null;
  const open = useOpen(new Set(current === null ? [] : [projectKey(current)]), text.trim() !== '');
  const size = useBuilderSchema(current ?? 0, current !== null).data?.tables.length ?? 0;

  return (
    <div className="flex flex-col">
      {size > FILTER_TABLES_OVER && <FilterField label={t('data.filter_tables')} value={text} onChange={setText} />}
      <div className={groupHeadClass}>
        <h2 className="min-w-0 truncate">{only === undefined ? t('tree.databases') : only.name}</h2>
        <Link to={only === undefined ? '/data' : `/data/${String(only.id)}`} className={groupLinkClass}>
          {t('tree.all')}
        </Link>
      </div>
      {only === undefined ? (
        <ul>
          {projects.map((project) => (
            <DatabaseRow
              key={project.id}
              project={project}
              place={place}
              filter={text}
              expanded={open.isOpen(projectKey(project.id))}
              onToggle={() => open.toggle(projectKey(project.id))}
            />
          ))}
        </ul>
      ) : (
        <TablesOf project={only} place={place} filter={text} hung={false} />
      )}
    </div>
  );
}
