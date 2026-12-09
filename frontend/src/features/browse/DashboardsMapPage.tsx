import { useState } from 'react';
import { Link } from 'react-router';

import { ErrorState } from '../../components/ErrorState';
import { SkeletonBar } from '../../components/Skeleton';
import { plural, t } from '../../i18n';
import { useMe } from '../auth/useMe';
import { PANEL_COLUMNS, seamedCellClass, seamedGridClass } from '../workspace/data/grids';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { allDashboards, matchPanels } from './browseModel';
import { MapHead, NoMatch, PageFilter } from './MapParts';
import { ProjectMap } from './ProjectMapPage';
import { ProjectPanel } from './ProjectPanel';

function PanelSkeletons() {
  return (
    <div role="status" aria-label={t('state.loading')} aria-busy="true" className={`${seamedGridClass} ${PANEL_COLUMNS}`}>
      {[0, 1, 2, 3, 4, 5].map((index) => (
        <div key={index} className={`${seamedCellClass} flex flex-col gap-3 px-4 pt-3.5 pb-4`}>
          <div className="flex items-center gap-3">
            <span className="block size-8 animate-pulse rounded-sm bg-skel" />
            <div className="flex flex-1 flex-col gap-1.5">
              <SkeletonBar className="w-1/2" />
              <SkeletonBar className="h-2 w-1/3" />
            </div>
          </div>
          <span className="block h-11.5 animate-pulse rounded-sm bg-skel" />
        </div>
      ))}
    </div>
  );
}

/** Nothing to browse: a person with no project is told so, and an admin is shown where one is added. */
function NoProjects() {
  const admin = useMe().data?.role === 'admin';
  return (
    <div className="mt-4.5 rounded-md border border-seam bg-panel px-4.5 py-5 text-control text-ink-2">
      <p>{t('workspace.empty')}</p>
      {admin && (
        <p className="mt-1 text-label">
          <Link to="/settings/databases" className="text-accent-text">
            {t('browse.add_project')}
          </Link>
        </p>
      )}
    </div>
  );
}

/**
 * `/dashboards`: one panel per project, each with its boards in miniature. With
 * one project it is that project's map, under the headline "اللوحات".
 */
export function DashboardsMapPage() {
  const tree = useWorkspaceTree();
  const [text, setText] = useState('');
  const projects = tree.data?.projects ?? [];
  if (tree.isSuccess && projects.length === 1 && projects[0] !== undefined) {
    return <ProjectMap projectId={projects[0].id} asAll />;
  }
  const shown = matchPanels(projects, text);
  const line = tree.isSuccess
    ? `${plural('browse.projects_count', projects.length, String(projects.length))} · ${plural('browse.dashboards_count', allDashboards(projects).length, String(allDashboards(projects).length))}`
    : undefined;
  return (
    <>
      <MapHead title={t('nav.dashboards')} line={line}>
        {tree.isSuccess && projects.length > 1 && <PageFilter label={t('tree.filter_projects')} value={text} onChange={setText} />}
      </MapHead>
      <div className="mt-4.5">
        {tree.isPending && <PanelSkeletons />}
        {tree.isError && <ErrorState error={tree.error} onRetry={() => void tree.refetch()} />}
        {tree.isSuccess && projects.length === 0 && <NoProjects />}
        {tree.isSuccess && projects.length > 1 && shown.length === 0 && <NoMatch message={t('browse.no_match').replace('{text}', text.trim())} onClear={() => setText('')} />}
        {shown.length > 0 && (
          <ul className={`${seamedGridClass} ${PANEL_COLUMNS}`}>
            {shown.map((match) => (
              <ProjectPanel key={match.project.id} match={match} />
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
