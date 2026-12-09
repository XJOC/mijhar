import { Link } from 'react-router';

import { ErrorState } from '../../components/ErrorState';
import { ShowColumnButton } from '../../components/ShowColumnButton';
import { t } from '../../i18n';
import { useMe } from '../auth/useMe';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { HomeRecent, RECENT_COLUMNS } from './HomeRecent';
import { TileSkeletons } from './MapParts';
import { useRecent } from './useFavorite';

function NoProjects() {
  const admin = useMe().data?.role === 'admin';
  return (
    <div className="rounded-md border border-seam bg-panel px-4.5 py-5.5 text-control text-ink-2">
      <p>{t('workspace.empty')}</p>
      {admin && (
        <Link to="/settings/databases" className="mt-2 inline-block text-label text-accent-text">
          {t('browse.add_project')}
        </Link>
      )}
    </div>
  );
}

/**
 * `/`: what the person opened lately, from every device. Projects and
 * favorites are in the sidebar, so they are not repeated here.
 */
export function HomePage() {
  const tree = useWorkspaceTree();
  const recent = useRecent();
  return (
    <>
      <div className="flex items-center gap-2">
        <ShowColumnButton />
        <h1 className="text-headline font-semibold">{t('nav.home')}</h1>
      </div>
      <section aria-labelledby="home-recent" className="min-w-0">
        <h2 id="home-recent" className="mt-6.5 mb-2.5 text-title font-semibold">
          {t('home.recent')}
        </h2>
        {(tree.isPending || (tree.isSuccess && recent.isPending)) && <TileSkeletons count={4} className={RECENT_COLUMNS} />}
        {tree.isError && <ErrorState error={tree.error} onRetry={() => void tree.refetch()} />}
        {tree.isSuccess && recent.isError && <ErrorState error={recent.error} onRetry={() => void recent.refetch()} />}
        {tree.isSuccess && tree.data.projects.length === 0 && <NoProjects />}
        {tree.isSuccess && tree.data.projects.length > 0 && recent.isSuccess && <HomeRecent recent={recent.data} tree={tree.data} />}
      </section>
    </>
  );
}
