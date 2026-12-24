import { useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';

import type { PublicLink } from '../../../api/types';
import { Button, buttonClass, IconButton } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { plural, t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { formatNumber } from '../../dashboards/charts/format';
import { formatRunTime } from '../../dashboards/runTime';
import { usePublicLinks } from '../../public/linkQueries';
import { useNow } from '../../public/useNow';
import { readFilter, linkSummary, visibleLinks, type LinkFilter, type LinkSummary } from './linkFilter';
import { LinksSkeleton, LinksTable } from './LinksTable';

/** A seamed sheet with a sentence and a way on: the list's empty, filtered-empty and error states. */
function StateNote({ title, glyph, children, actions }: { title: string; glyph: ReactNode; children: ReactNode; actions: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-2.5 rounded-md border border-seam bg-panel px-7 py-6">
      <h2 className="flex items-center gap-2 text-title font-semibold">
        {glyph}
        {title}
      </h2>
      <div className="flex max-w-[60ch] flex-col gap-1.5 text-control text-ink-2 text-pretty">{children}</div>
      <div className="mt-1 flex flex-wrap gap-2">{actions}</div>
    </div>
  );
}

function Toolbar({ summary, filter, onFilter }: { summary: LinkSummary; filter: LinkFilter; onFilter: (next: LinkFilter) => void }) {
  const option = (id: LinkFilter, label: string, count: number) => (
    <button
      key={id}
      type="button"
      aria-pressed={filter === id}
      onClick={() => onFilter(id)}
      className="inline-flex h-option items-center gap-1.5 rounded-sm px-2.5 text-control text-muted transition-colors duration-150 ease-standard hover:text-ink aria-pressed:bg-panel-2 aria-pressed:font-medium aria-pressed:text-ink aria-pressed:ring-1 aria-pressed:ring-seam-strong aria-pressed:ring-inset max-phone:h-field max-phone:flex-1 max-phone:justify-center"
    >
      {label}
      <span className="font-figure text-figure-small">{formatNumber(count)}</span>
    </button>
  );
  const count = fill(t('links.summary'), {
    links: plural('share.links', summary.all, formatNumber(summary.all)),
    dashboards: plural('links.dashboards', summary.dashboards, formatNumber(summary.dashboards)),
  });
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <div role="group" aria-label={t('links.filter_label')} className="flex rounded-md border border-seam bg-panel p-0.75 max-phone:w-full">
        {option('all', t('links.filter_all'), summary.all)}
        {option('stale', t('links.filter_stale'), summary.stale)}
      </div>
      <span className="text-label text-muted">{count}</span>
    </div>
  );
}

/** The list of links is read; the page decides which of its states to draw. */
function Body({ links, filter, onFilter, now }: { links: readonly PublicLink[]; filter: LinkFilter; onFilter: (next: LinkFilter) => void; now: number }) {
  const [revoked, setRevoked] = useState(false);
  const summary = linkSummary(links, now);
  const shown = visibleLinks(links, filter, now);
  if (links.length === 0) {
    return (
      <StateNote
        title={t('links.empty_title')}
        glyph={<Icon name="check" className="text-up" />}
        actions={
          <Link to="/" className={`${buttonClass()} no-underline`}>
            {t('links.empty_go')}
          </Link>
        }
      >
        <p>{t('links.empty_text')}</p>
        <p>{t('links.empty_how')}</p>
      </StateNote>
    );
  }
  return (
    <>
      <Toolbar summary={summary} filter={filter} onFilter={onFilter} />
      <p role="status" className="text-label text-up empty:hidden">
        {revoked && t('share.revoked')}
      </p>
      {shown.length === 0 ? (
        <StateNote
          title={t('links.stale_empty_title')}
          glyph={<Icon name="check" className="text-up" />}
          actions={
            <button type="button" onClick={() => onFilter('all')} className={buttonClass()}>
              {t('links.show_all')}
            </button>
          }
        >
          <p>{t('links.stale_empty_text')}</p>
        </StateNote>
      ) : (
        <LinksTable links={shown} now={now} onRevoked={() => setRevoked(true)} />
      )}
    </>
  );
}

/** Admin › الروابط العامة: every public link of every dashboard, with the way to revoke each. */
export function PublicLinksPage() {
  const links = usePublicLinks(null);
  const [params, setParams] = useSearchParams();
  const now = useNow();
  const filter = readFilter(params.get('filter'));
  const onFilter = (next: LinkFilter) => setParams(next === 'all' ? {} : { filter: next }, { replace: true });

  let body: ReactNode = <LinksSkeleton />;
  if (links.isError) {
    body = (
      <StateNote title={t('links.error_title')} glyph={<Icon name="warn" className="text-down" />} actions={<Button onClick={() => void links.refetch()}>{t('action.retry')}</Button>}>
        <p role="alert">{t('links.error_text')}</p>
      </StateNote>
    );
  } else if (links.isSuccess) {
    body = <Body links={links.data} filter={filter} onFilter={onFilter} now={now} />;
  }
  return (
    <section className="flex max-w-6xl flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-x-5 gap-y-3">
        <div>
          <h1 className="text-headline font-semibold">{t('admin.public_links')}</h1>
          <p className="mt-0.5 text-control text-muted text-pretty">{t('links.desc')}</p>
        </div>
        <div className="flex items-center gap-2">
          {links.isSuccess && (
            <span className="text-label text-muted">
              {fill(t('links.fresh'), { time: '' })}
              <time dateTime={new Date(links.dataUpdatedAt).toISOString()} dir="ltr" className="font-figure text-figure-small">
                {formatRunTime(links.dataUpdatedAt)}
              </time>
            </span>
          )}
          <IconButton label={t('links.refresh')} disabled={links.isFetching} onClick={() => void links.refetch()}>
            <Icon name="refresh" className={links.isFetching ? 'animate-spin' : ''} />
          </IconButton>
        </div>
      </div>
      {body}
    </section>
  );
}
