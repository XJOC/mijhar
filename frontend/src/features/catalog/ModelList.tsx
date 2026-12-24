import { useRef, useState } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router';

import type { Model } from '../../api/catalogTypes';
import { Button, buttonClass } from '../../components/Button';
import { EmptyBlock } from '../../components/EmptyState';
import { SkeletonBar } from '../../components/Skeleton';
import { t } from '../../i18n';
import { NoMatch, PageFilter } from '../browse/MapParts';
import { foldName, matchScore, searchWords } from '../find/matching';
import { useGridShape } from '../workspace/data/grids';
import { CatalogHead, StoppedTag, type Scope } from './catalogParts';
import { catalogPath, type CatalogRoute } from './catalogRoute';

const COLUMNS = 'grid-cols-3 max-[1060px]:grid-cols-2 max-phone:grid-cols-1';

/** A model as one link: its name, what it holds, and what one of its rows is. A stopped one opens for review. */
function ModelCard({ route, model, cell }: { route: CatalogRoute; model: Model; cell: string }) {
  const { name, description, grain } = model.definition;
  const target = model.active ? { modelId: model.id, metrics: route.metrics } : { questionId: model.question_id };
  return (
    <li className={`${cell} flex min-w-0 flex-col items-start gap-1 p-4.5 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:-outline-offset-2 has-[a:focus-visible]:outline-accent`}>
      <div className="flex max-w-full flex-wrap items-center gap-x-2.5 gap-y-1">
        <h2 className="min-w-0 text-title font-semibold">
          <Link to={catalogPath(route, target)} className="text-ink no-underline outline-none after:absolute after:inset-0 after:content-['']">
            <bdi>{name}</bdi>
          </Link>
        </h2>
        {!model.active && <StoppedTag />}
      </div>
      <p className="line-clamp-3 text-control text-ink-2 text-pretty"><bdi>{description}</bdi></p>
      <p className="mt-auto pt-2 text-label text-muted">
        {model.active ? <>{t('catalogHome.grain')} · <bdi>{grain}</bdi></> : t('catalogHome.review')}
      </p>
    </li>
  );
}

export function ModelSkeletons() {
  const { grid, still } = useGridShape();
  return (
    <div role="status" aria-label={t('state.loading')} aria-busy="true">
      <ul className={`${grid} ${COLUMNS}`}>
        {[0, 1, 2].map((item) => (
          <li key={item} className={`${still} flex flex-col gap-3 p-4.5`}>
            <SkeletonBar className="h-4 w-1/2" />
            <SkeletonBar className="w-full" />
            <SkeletonBar className="mb-6 w-3/5" />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** No model yet: an admin makes one from a saved question, and anyone else still has the tables. */
function Empty({ route, admin }: { route: CatalogRoute; admin: boolean }) {
  const canReturn = useOutletContext<boolean>();
  const navigate = useNavigate();
  const builder = `/questions/new?folder=${String(route.folderId)}&database=${String(route.projectId)}`;
  return (
    <EmptyBlock title={t('catalogHome.emptyTitle')} message={t(admin ? 'catalogHome.emptyAdmin' : 'catalogHome.empty')}>
      {canReturn && !admin ? (
        <Button variant="primary" className="max-phone:h-11" onClick={() => void navigate(-1)}>{t('catalogHome.builder')}</Button>
      ) : (
        <Link to={admin ? `/folders/${String(route.folderId)}` : builder} className={`${buttonClass('primary')} no-underline max-phone:h-11`}>
          {t(admin ? 'catalogHome.folder' : 'catalogHome.builder')}
        </Link>
      )}
    </EmptyBlock>
  );
}

/** The catalog itself: the models of one database, to ask from or to take a shared metric from. */
export function ModelList({ route, access, models }: Scope & { models: Model[] }) {
  const [text, setText] = useState('');
  const search = useRef<HTMLInputElement>(null);
  const { grid, cell } = useGridShape();
  const words = searchWords(text);
  const shown = words.length === 0 ? models : models.filter(({ definition: { name, description } }) =>
    matchScore(foldName(`${name} ${description}`), words) !== null);
  function clear() {
    setText('');
    search.current?.focus();
  }
  return (
    <>
      <CatalogHead route={route} access={access} line={t(route.metrics ? 'catalogHome.forMetrics' : 'catalogHome.forQuestions')}>
        {models.length > 0 && <PageFilter ref={search} label={t('catalogHome.search')} value={text} onChange={setText} />}
      </CatalogHead>
      <div className="mt-6.5">
        {models.length === 0 && <Empty route={route} admin={access.admin} />}
        {models.length > 0 && shown.length === 0 && <NoMatch message={t('catalogHome.noMatches')} onClear={clear} />}
        {shown.length > 0 && (
          <ul className={`${grid} ${COLUMNS}`}>
            {shown.map((model) => <ModelCard key={model.id} route={route} model={model} cell={cell} />)}
          </ul>
        )}
      </div>
    </>
  );
}
