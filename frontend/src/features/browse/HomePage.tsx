import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { ErrorState } from '../../components/ErrorState';
import { SkeletonBar } from '../../components/Skeleton';
import { t } from '../../i18n';
import { useMe } from '../auth/useMe';
import { seamedCellClass, seamedGridClass } from '../workspace/data/grids';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { HOME_PROJECTS } from './browseModel';
import { FAVORITE_COLUMNS, HomeFavorites } from './HomeFavorites';
import { HomeProjects, PROJECT_COLUMNS } from './HomeProjects';
import { HomeRecent } from './HomeRecent';
import { TileSkeletons } from './MapParts';
import { useRecent } from './useFavorite';

function Section({ id, title, link, children }: { id: string; title: string; link?: { to: string; label: string }; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="min-w-0">
      <div className="mt-6.5 mb-2.5 flex items-baseline justify-between gap-3">
        <h2 id={id} className="text-title font-semibold">
          {title}
        </h2>
        {link !== undefined && (
          <Link to={link.to} className="text-label text-accent-text no-underline hover:underline">
            {link.label}
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

/** What stands in a list that waits for the tree: the same words as the error, so the page reads as one failure. */
function Waiting({ message }: { message: string }) {
  return <p className="rounded-md border border-seam bg-panel px-4.5 py-5.5 text-control text-ink-2">{message}</p>;
}

function RowSkeletons() {
  return (
    <div role="status" aria-label={t('state.loading')} aria-busy="true" className="overflow-hidden rounded-md border border-seam bg-panel">
      {[0, 1, 2, 3, 4].map((index) => (
        <div key={index} className="flex min-h-13 items-center gap-3 border-t border-grid px-3.5 first:border-t-0">
          <span className="block size-4 animate-pulse rounded-sm bg-skel" />
          <div className="flex flex-1 flex-col gap-1.5">
            <SkeletonBar className="w-1/2" />
            <SkeletonBar className="h-2 w-1/3" />
          </div>
        </div>
      ))}
    </div>
  );
}

function CellSkeletons() {
  return (
    <div role="status" aria-label={t('state.loading')} aria-busy="true">
      <ul className={`${seamedGridClass} ${PROJECT_COLUMNS}`}>
        {[0, 1, 2, 3].map((index) => (
          <li key={index} className={`${seamedCellClass} flex min-h-17 items-center gap-3 px-3.5 py-3`}>
            <span className="block size-8 animate-pulse rounded-sm bg-skel" />
            <div className="flex flex-1 flex-col gap-1.5">
              <SkeletonBar className="w-3/5" />
              <SkeletonBar className="h-2 w-2/5" />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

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
 * `/`: what was opened lately, the starred dashboards, and every project, from the
 * tree already loaded plus one request for the recent list. Outside an error the
 * projects always show, so there is always a way forward.
 */
export function HomePage() {
  const tree = useWorkspaceTree();
  const recent = useRecent();
  const projects = tree.data?.projects ?? [];
  const shown = projects.slice(0, HOME_PROJECTS);
  return (
    <>
      <h1 className="text-headline font-semibold">{t('nav.home')}</h1>
      <Section id="home-favorites" title={t('home.favorites')}>
        {tree.isPending && <TileSkeletons count={4} className={FAVORITE_COLUMNS} />}
        {tree.isError && <ErrorState error={tree.error} onRetry={() => void tree.refetch()} />}
        {tree.isSuccess && <HomeFavorites tree={tree.data} recent={recent.data} />}
      </Section>
      <div className="grid grid-cols-2 gap-x-6 max-[1060px]:grid-cols-1">
        <Section id="home-recent" title={t('home.recent')}>
          {(tree.isPending || (tree.isSuccess && recent.isPending)) && <RowSkeletons />}
          {tree.isError && <Waiting message={t('home.recent_waits')} />}
          {tree.isSuccess && recent.isError && <ErrorState error={recent.error} onRetry={() => void recent.refetch()} />}
          {tree.isSuccess && recent.isSuccess && <HomeRecent recent={recent.data} tree={tree.data} />}
        </Section>
        <Section
          id="home-projects"
          title={t('home.projects')}
          {...(projects.length > HOME_PROJECTS ? { link: { to: '/dashboards', label: t('home.all_projects').replace('{count}', String(projects.length)) } } : {})}
        >
          {tree.isPending && <CellSkeletons />}
          {tree.isError && <Waiting message={t('home.projects_wait')} />}
          {tree.isSuccess && projects.length === 0 && <NoProjects />}
          {shown.length > 0 && <HomeProjects projects={shown} />}
        </Section>
      </div>
    </>
  );
}
