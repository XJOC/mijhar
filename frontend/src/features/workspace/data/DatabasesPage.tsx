import { Link, Navigate } from 'react-router';

import type { WorkspaceDatabase } from '../../../api/types';
import { buttonClass } from '../../../components/Button';
import { ErrorState } from '../../../components/ErrorState';
import { ShowColumnButton } from '../../../components/ShowColumnButton';
import { SkeletonBar } from '../../../components/Skeleton';
import { Icon } from '../../../components/icons';
import { plural, t } from '../../../i18n';
import { useMe } from '../../auth/useMe';
import { MapHead } from '../../browse/MapParts';
import { LINE_ACTION } from '../../dashboards/cardTools';
import { formatNumber } from '../../dashboards/charts/format';
import { Monogram } from '../Monogram';
import { seesDatabases } from '../treeModel';
import { useWorkspaceTree } from '../useWorkspaceTree';
import { engineLabel } from './dataModel';
import { CELL_COLUMNS, useGridShape } from './grids';

/** The admin's way to where databases are added and changed. */
function ConnectionsLink({ className }: { className: string }) {
  return (
    <Link to="/settings/databases" className={`${className} no-underline`}>
      <Icon name="settings" />
      {t('admin.projects')}
    </Link>
  );
}

/** A database: its monogram, name and engine. The name's link stretches over the cell. */
function DatabaseCell({ database, className }: { database: WorkspaceDatabase; className: string }) {
  return (
    <li
      className={`${className} flex min-w-0 items-start gap-3 p-3.5 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:-outline-offset-2 has-[a:focus-visible]:outline-accent`}
    >
      <Monogram name={database.name} size="lg" />
      <span className="flex min-w-0 flex-col items-start">
        <Link
          to={`/data/${String(database.id)}`}
          className="max-w-full font-medium break-words text-ink no-underline outline-none after:absolute after:inset-0 after:content-['']"
        >
          {database.name}
        </Link>
        <span dir="ltr" className="font-mono text-mono-small text-muted">
          {engineLabel(database.kind)}
        </span>
        {/* Only an admin's tree holds a database that is off. */}
        {!database.is_active && <span className="text-label-small text-down">{t('data.inactive')}</span>}
      </span>
    </li>
  );
}

function Cells({ databases }: { databases: readonly WorkspaceDatabase[] }) {
  const { grid, cell } = useGridShape();
  return (
    <ul className={`${grid} ${CELL_COLUMNS}`}>
      {databases.map((database) => (
        <DatabaseCell key={database.id} database={database} className={cell} />
      ))}
    </ul>
  );
}

function CellSkeletons() {
  const { grid, cell } = useGridShape();
  return (
    <div role="status" aria-label={t('state.loading')} aria-busy="true" className={`${grid} ${CELL_COLUMNS}`}>
      {Array.from({ length: 5 }, (_, index) => (
        <div key={index} className={`${cell} flex gap-3 p-3.5`}>
          <span className="size-control shrink-0 animate-pulse rounded-sm bg-skel" />
          <span className="flex flex-1 flex-col gap-2 pt-1">
            <SkeletonBar className="w-3/5" />
            <SkeletonBar className="h-2 w-2/5" />
          </span>
        </div>
      ))}
    </div>
  );
}

/** Only an admin gets here with none: anyone else is sent home. */
function NoDatabases() {
  return (
    <div className="rounded-sheet bg-panel px-4.5 py-5.5 text-control text-ink-2">
      <p>{t('data.none')}</p>
      <p className="mt-1 text-label text-muted">{t('data.none_hint')}</p>
      <Link to="/settings/databases/new" className={`${buttonClass('primary')} mt-3 no-underline`}>
        <Icon name="plus" />
        {t('projects.add')}
      </Link>
    </div>
  );
}

/**
 * `/data`: the databases the person may browse. It reads the workspace tree
 * alone, so listing them asks no database for its tables.
 */
export function DatabasesPage() {
  const tree = useWorkspaceTree();
  const admin = useMe().data?.role === 'admin';
  const databases = tree.data?.databases;
  if (databases !== undefined && !seesDatabases(databases, admin)) {
    return <Navigate to="/" replace />;
  }
  const count = databases?.length ?? 0;
  return (
    <div className="flex flex-col gap-4">
      <MapHead lead={<ShowColumnButton />} title={t('nav.data')} line={count > 0 ? plural('data.databases_count', count, formatNumber(count)) : undefined}>
        {admin && count > 0 && <ConnectionsLink className={`${LINE_ACTION} max-phone:-ms-2.75 max-phone:self-start`} />}
      </MapHead>
      {tree.isPending && <CellSkeletons />}
      {/* A later reload that fails keeps the list already shown. */}
      {tree.isError && databases === undefined && <ErrorState error={tree.error} onRetry={() => void tree.refetch()} />}
      {databases !== undefined && (count === 0 ? <NoDatabases /> : <Cells databases={databases} />)}
    </div>
  );
}
