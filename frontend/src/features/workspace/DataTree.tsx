import { lazy, Suspense } from 'react';
import { Link } from 'react-router';

import type { WorkspaceProject } from '../../api/types';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import type { RoutePlace } from './currentProject';
import { Monogram } from './Monogram';
import { groupHeadClass, leafItemClass } from './navStyles';

// The tables, with the schema hooks they need, load only when a table is open.
const OpenTables = lazy(() => import('./OpenTables').then((module) => ({ default: module.OpenTables })));

/** A database is a link to its page; its tables hang under it only while one of them is open. */
function DatabaseRow({ project, place }: { project: WorkspaceProject; place: RoutePlace }) {
  const here = place.projectId === project.id;
  const openTable = here ? place.table : null;
  return (
    <li>
      <Link to={`/data/${String(project.id)}`} aria-current={here && openTable === null ? 'page' : undefined} className={leafItemClass}>
        <Monogram name={project.name} />
        <span className="min-w-0 flex-1 truncate">{project.name}</span>
      </Link>
      {openTable !== null && (
        <Suspense
          fallback={
            <div className="px-2.5 py-2">
              <Skeleton lines={3} />
            </div>
          }
        >
          <OpenTables projectId={project.id} openTable={openTable} />
        </Suspense>
      )}
    </li>
  );
}

/** "البيانات": the databases the person may browse. */
export function DataTree({ projects, place }: { projects: readonly WorkspaceProject[]; place: RoutePlace }) {
  return (
    <section aria-label={t('nav.data')}>
      <div className={groupHeadClass}>
        <h2>{t('nav.data')}</h2>
      </div>
      <ul>
        {projects.map((project) => (
          <DatabaseRow key={project.id} project={project} place={place} />
        ))}
      </ul>
    </section>
  );
}
