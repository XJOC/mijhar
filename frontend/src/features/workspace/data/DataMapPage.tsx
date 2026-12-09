import { Navigate } from 'react-router';

import { ErrorState } from '../../../components/ErrorState';
import { SkeletonBar } from '../../../components/Skeleton';
import { plural, t } from '../../../i18n';
import { useProjects } from '../../admin/adminQueries';
import { useMe } from '../../auth/useMe';
import { browsableProjects } from '../sections';
import { useWorkspaceTree } from '../useWorkspaceTree';
import { DatabasePanel } from './DatabasePanel';
import { engineOf } from './dataModel';
import { PANEL_COLUMNS, seamedGridClass } from './grids';

function Skeletons() {
  return (
    <div role="status" aria-label={t('state.loading')} aria-busy="true" className={`${seamedGridClass} ${PANEL_COLUMNS}`}>
      {[0, 1, 2].map((index) => (
        <div key={index} className="flex flex-col gap-3 -ms-px -mt-px border border-seam bg-panel p-4">
          <SkeletonBar className="h-8 w-2/3" />
          <SkeletonBar className="w-1/2" />
          <SkeletonBar className="w-4/5" />
        </div>
      ))}
    </div>
  );
}

/**
 * `/data`: one panel per database the person may browse, each with its table
 * count and three largest tables. With one database the step is skipped. The
 * engine's name comes from the admin's project list, so a viewer sees none.
 */
export function DataMapPage() {
  const tree = useWorkspaceTree();
  const admin = useMe().data?.role === 'admin';
  const engines = useProjects(admin);
  const projects = browsableProjects(tree.data);

  if (projects.length === 1 && projects[0] !== undefined) {
    return <Navigate to={`/data/${String(projects[0].id)}`} replace />;
  }
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-headline font-semibold">{t('nav.data')}</h1>
        {tree.isSuccess && (
          <p className="text-control text-muted">{plural('data.map_line', projects.length, String(projects.length))}</p>
        )}
      </div>
      {tree.isPending && <Skeletons />}
      {tree.isError && <ErrorState error={tree.error} onRetry={() => void tree.refetch()} />}
      {tree.isSuccess && projects.length === 0 && <p className="py-6 text-control text-ink-2">{t('data.no_databases')}</p>}
      {projects.length > 1 && (
        <ul className={`${seamedGridClass} ${PANEL_COLUMNS}`}>
          {projects.map((project) => (
            <DatabasePanel key={project.id} project={project} engine={engineOf(engines.data, project.id)} />
          ))}
        </ul>
      )}
    </div>
  );
}
