import { lazy, Suspense } from 'react';
import { Link } from 'react-router';

import type { WorkspaceDatabase } from '../../api/types';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import type { RoutePlace } from './currentProject';
import { Monogram } from './Monogram';
import { groupHeadClass, leafItemClass } from './navStyles';

// The tables, with the schema hooks they need, load only when a table is open.
const OpenTables = lazy(() => import('./OpenTables').then((module) => ({ default: module.OpenTables })));

/** A database is a link to its page; its tables hang under it only while one of them is open. */
function DatabaseRow({ database, place }: { database: WorkspaceDatabase; place: RoutePlace }) {
  const here = place.projectId === database.id;
  const openTable = here ? place.table : null;
  return (
    <li>
      <Link to={`/data/${String(database.id)}`} aria-current={here && openTable === null ? 'page' : undefined} className={leafItemClass}>
        <Monogram name={database.name} />
        <span className="min-w-0 flex-1 truncate">{database.name}</span>
        {/* Only an admin's tree holds a database that is off. */}
        {!database.is_active && <span className="shrink-0 text-label-small text-down">{t('data.inactive')}</span>}
      </Link>
      {openTable !== null && (
        <Suspense
          fallback={
            <div className="px-2.5 py-2">
              <Skeleton lines={3} />
            </div>
          }
        >
          <OpenTables projectId={database.id} openTable={openTable} />
        </Suspense>
      )}
    </li>
  );
}

/** "البيانات": the databases the person may browse. */
export function DataTree({ databases, place }: { databases: readonly WorkspaceDatabase[]; place: RoutePlace }) {
  return (
    <section aria-label={t('nav.data')}>
      <div className={groupHeadClass}>
        <h2>{t('nav.data')}</h2>
      </div>
      <ul>
        {databases.map((database) => (
          <DatabaseRow key={database.id} database={database} place={place} />
        ))}
      </ul>
    </section>
  );
}
