import { useState } from 'react';
import { useParams } from 'react-router';

import type { WorkspaceProject } from '../../api/types';
import { Breadcrumbs } from '../../components/Breadcrumbs';
import { Button } from '../../components/Button';
import { ErrorState, NotFound } from '../../components/ErrorState';
import { Icon } from '../../components/icons';
import { plural, t } from '../../i18n';
import { Monogram } from '../workspace/Monogram';
import { dashboardCount } from '../workspace/treeModel';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { dashboardsMatching, FILTER_DASHBOARDS_OVER } from './browseModel';
import { EditingScope } from './EditingScope';
import { useEditing } from './editing';
import { FolderGroup } from './FolderGroup';
import { MapHead, NoMatch, PageFilter, TileSkeletons } from './MapParts';
import { MAP_COLUMNS } from './spans';
import { NewFolderStrip } from './Strips';

function countLine(project: WorkspaceProject, asAll: boolean): string {
  const folders = plural('browse.folders_count', project.folders.length, String(project.folders.length));
  const dashboards = dashboardCount(project.folders);
  const line = `${folders} · ${plural('browse.dashboards_count', dashboards, String(dashboards))}`;
  return asAll ? `${line} ${t('browse.in_project').replace('{project}', project.name)}` : line;
}

function NoFolders() {
  const { editing, edit, canEdit } = useEditing();
  return (
    <div className="mt-4.5 rounded-md border border-seam bg-panel px-4.5 py-5 text-control text-ink-2">
      <p>{t('browse.no_folders')}</p>
      <p className="mt-1 text-label text-muted">{canEdit ? t('browse.no_folders_admin') : t('browse.no_folders_viewer')}</p>
      {canEdit && editing.kind !== 'new-folder' && (
        <Button className="mt-3" onClick={() => edit({ kind: 'new-folder' })}>
          <Icon name="folder" />
          {t('browse.new_folder')}
        </Button>
      )}
    </div>
  );
}

function Folders({ project, filter, onClear }: { project: WorkspaceProject; filter: string; onClear: () => void }) {
  const { editing } = useEditing();
  const matches = project.folders.some((folder) => dashboardsMatching(folder, filter).length > 0);
  return (
    <>
      {editing.kind === 'new-folder' && (
        <div className="mt-4.5">
          <NewFolderStrip projectId={project.id} />
        </div>
      )}
      {project.folders.length === 0 && <NoFolders />}
      {filter.trim() !== '' && !matches && <NoMatch message={t('browse.no_dashboard_match').replace('{text}', filter.trim())} onClear={onClear} />}
      {project.folders.length > 0 && (matches || filter.trim() === '') && (
        <div className={`mt-4.5 grid gap-x-4 gap-y-6.5 ${MAP_COLUMNS}`}>
          {project.folders.map((folder, index) => (
            <FolderGroup
              key={folder.id}
              folder={folder}
              projectId={project.id}
              withHead
              place={{ first: index === 0, last: index === project.folders.length - 1 }}
              filter={filter}
            />
          ))}
        </div>
      )}
    </>
  );
}

function Loaded({ project, asAll }: { project: WorkspaceProject; asAll: boolean }) {
  const { editing, edit, canEdit } = useEditing();
  const [filter, setFilter] = useState('');
  const crumbs = [{ label: t('nav.dashboards'), to: '/dashboards' }, { label: project.name }];
  return (
    <>
      {!asAll && <Breadcrumbs items={crumbs} />}
      <div className={asAll ? '' : 'mt-2'}>
        <MapHead
          lead={asAll ? undefined : <Monogram name={project.name} size="lg" />}
          title={asAll ? t('nav.dashboards') : project.name}
          line={countLine(project, asAll)}
        >
          {dashboardCount(project.folders) > FILTER_DASHBOARDS_OVER && (
            <PageFilter label={t('browse.filter_dashboards')} value={filter} onChange={setFilter} />
          )}
          {canEdit && editing.kind !== 'new-folder' && (
            <Button onClick={() => edit({ kind: 'new-folder' })}>
              <Icon name="folder" />
              {t('browse.new_folder')}
            </Button>
          )}
        </MapHead>
      </div>
      <Folders project={project} filter={filter} onClear={() => setFilter('')} />
    </>
  );
}

/**
 * A project's map: its folders packed on the page, each over its dashboards in
 * miniature. With one project in the whole tree, `/dashboards` shows this too,
 * under the headline "اللوحات".
 */
export function ProjectMap({ projectId, asAll = false }: { projectId: number; asAll?: boolean }) {
  const tree = useWorkspaceTree();
  const project = tree.data?.projects.find((item) => item.id === projectId);
  return (
    <EditingScope>
      {tree.isPending && (
        <>
          <MapHead title={t('nav.dashboards')} />
          <div className="mt-4.5">
            <TileSkeletons count={4} />
          </div>
        </>
      )}
      {tree.isError && (
        <>
          <MapHead title={t('nav.dashboards')} />
          <ErrorState error={tree.error} onRetry={() => void tree.refetch()} />
        </>
      )}
      {tree.isSuccess && (project === undefined ? <NotFound message={t('state.not_found')} /> : <Loaded project={project} asAll={asAll} />)}
    </EditingScope>
  );
}

/** `/projects/:id`. */
export function ProjectMapPage() {
  return <ProjectMap projectId={Number(useParams().id)} />;
}
