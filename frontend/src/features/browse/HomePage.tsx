import { useLocation } from 'react-router';

import type { RecentView } from '../../api/navigation';
import type { WorkspaceTree } from '../../api/types';
import { buttonClass } from '../../components/Button';
import { ErrorState } from '../../components/ErrorState';
import { Icon } from '../../components/icons';
import { ShowColumnButton } from '../../components/ShowColumnButton';
import { t } from '../../i18n';
import { LINE_ACTION } from '../dashboards/cardTools';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { EditingScope } from './EditingScope';
import { isNewProjectState, NOT_EDITING, useEditing, type Editing } from './editing';
import { HomeRecent, RECENT_COLUMNS, recentCards } from './HomeRecent';
import { TileSkeletons } from './MapParts';
import { NewFolderStrip } from './Strips';
import { useRecent } from './useFavorite';

const NEW_PROJECT: Editing = { kind: 'new-folder', parentId: null };

function NewProjectButton({ className }: { className: string }) {
  const { editing, edit, admin } = useEditing();
  if (!admin || editing.kind === 'new-folder') {
    return null;
  }
  return (
    <button type="button" className={className} onClick={() => edit(NEW_PROJECT)}>
      <Icon name="plus" />
      {t('browse.new_project')}
    </button>
  );
}

function NoProjects() {
  return (
    <div className="rounded-sheet bg-panel px-4.5 py-5.5 text-control text-ink-2">
      <p>{t('workspace.empty')}</p>
      <NewProjectButton className={`${buttonClass('primary')} mt-3`} />
    </div>
  );
}

/** Nothing to start from: no project, and no table opened lately either. */
function Opened({ tree, recent }: { tree: WorkspaceTree; recent: readonly RecentView[] }) {
  if (tree.projects.length === 0 && recentCards(recent, tree).length === 0) {
    return <NoProjects />;
  }
  return <HomeRecent recent={recent} tree={tree} />;
}

function Home() {
  const tree = useWorkspaceTree();
  const recent = useRecent();
  const { editing } = useEditing();
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <ShowColumnButton />
        <h1 className="text-board-title font-bold max-phone:text-headline">{t('nav.home')}</h1>
        {tree.isSuccess && tree.data.projects.length > 0 && <NewProjectButton className={`${LINE_ACTION} ms-auto`} />}
      </div>
      {editing.kind === 'new-folder' && (
        <div className="mt-4.5">
          <NewFolderStrip parentId={null} />
        </div>
      )}
      <section aria-labelledby="home-recent" className="min-w-0">
        <h2 id="home-recent" className="mt-6.5 mb-2.5 text-title font-semibold">
          {t('home.recent')}
        </h2>
        {(tree.isPending || (tree.isSuccess && recent.isPending)) && <TileSkeletons count={3} className={RECENT_COLUMNS} />}
        {tree.isError && <ErrorState error={tree.error} onRetry={() => void tree.refetch()} />}
        {tree.isSuccess && recent.isError && <ErrorState error={recent.error} onRetry={() => void recent.refetch()} />}
        {tree.isSuccess && recent.isSuccess && <Opened tree={tree.data} recent={recent.data} />}
      </section>
    </>
  );
}

/**
 * `/`: what the person opened lately, from every device, and for an admin a new
 * project. Projects and favorites are in the sidebar, so they are not repeated
 * here.
 */
export function HomePage() {
  const location = useLocation();
  const initial = isNewProjectState(location.state) ? NEW_PROJECT : NOT_EDITING;
  return (
    // Keyed by the visit, so asking again for a new project while here opens the strip.
    <EditingScope key={location.key} initial={initial}>
      <Home />
    </EditingScope>
  );
}
