import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useOutletContext, useSearchParams } from 'react-router';

import type { Model, ModelField } from '../../api/catalogTypes';
import { ApiError } from '../../api/client';
import { accessDenied, currentAccessKey } from '../../api/session';
import { Breadcrumbs } from '../../components/Breadcrumbs';
import { Button, buttonClass } from '../../components/Button';
import { ErrorState, NotFound } from '../../components/ErrorState';
import { inputClass } from '../../components/form';
import { Icon } from '../../components/icons';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { useMe } from '../auth/useMe';
import { questionPath } from '../questions/path';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { catalogQuery, watchSourceLoss, type CatalogContent } from './catalogData';
import { catalogAccess, catalogPath, readCatalogRoute, type CatalogRoute } from './catalogRoute';
import { DerivedQuestions } from './DerivedQuestions';
import { Metrics } from './Metrics';
import { ModelEditor } from './ModelEditor';

type Access = NonNullable<ReturnType<typeof catalogAccess>>;
type Scope = { route: CatalogRoute; access: Access };
const action = 'min-h-11 min-w-11 h-auto! max-w-full py-1.5 text-center wrap-anywhere whitespace-normal!';

function Missing() {
  return <div className="[&_a]:min-h-11 [&_button]:size-11"><NotFound message={t('state.not_found')} /></div>;
}

function Failure({ query }: { query: { error: unknown; refetch: () => Promise<unknown> } }) {
  if (query.error instanceof ApiError && [401, 403, 404].includes(query.error.status)) return <Missing />;
  return (
    <div className="[&_button]:min-h-11 [&_button]:min-w-11">
      <ErrorState error={query.error} onRetry={() => void query.refetch()} />
    </div>
  );
}

export function CatalogPage() {
  const me = useMe();
  const tree = useWorkspaceTree();
  const [params] = useSearchParams();
  const location = useLocation();
  const route = readCatalogRoute(params);
  if (!route || accessDenied()) return <Missing />;
  if (me.isPending || tree.isPending || me.fetchStatus !== 'idle' || tree.fetchStatus !== 'idle') {
    return <Skeleton lines={6} />;
  }
  if (me.isError) return <Failure query={me} />;
  if (tree.isError) return <Failure query={tree} />;
  const access = catalogAccess(me.data, tree.data, route);
  if (!access) return <Missing />;
  return <Visit key={access.identity + location.key} access={access} route={route} />;
}

function Visit(props: Scope) {
  const client = useQueryClient();
  const [closed, close] = useState(false);
  useLayoutEffect(() => watchSourceLoss(client, () => close(true)), [client]);
  return closed ? <Missing /> : <CatalogScreen {...props} />;
}

function CatalogScreen({ route, access }: Scope) {
  const query = useQuery(catalogQuery(route, access));
  if (query.isPending || query.fetchStatus !== 'idle') return <Skeleton lines={6} />;
  if (query.isError) return <Failure query={query} />;
  const content = query.data;
  if (!content) return <Missing />;
  return (
    <div className="mx-auto flex min-w-0 max-w-5xl flex-col gap-4 text-body wrap-anywhere">
      <Header access={access} route={route} content={content} />
      {content.kind === 'edit' ? (
        <Review access={access} route={route} source={content} />
      ) : content.kind === 'list' ? (
        <ModelList route={route} models={content.models} admin={access.admin} />
      ) : (
        <SelectedModel route={route} model={content.model} admin={access.admin} />
      )}
    </div>
  );
}

function Header({ access, route, content }: Scope & { content: CatalogContent }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  const crumbs = [
    { label: t('nav.home'), to: '/' },
    { label: access.folder.name, to: `/folders/${String(route.folderId)}` },
  ];
  if (content.kind !== 'list') crumbs.push({ label: t('catalogHome.title'), to: catalogPath(route, { metrics: route.metrics }) });
  const title = content.kind === 'list' ? t('catalogHome.title') :
    content.kind === 'model' ? content.model.definition.name : content.title;
  return (
    <header className="flex min-w-0 flex-col gap-2 [&_nav_a]:inline-flex [&_nav_a]:min-h-11 [&_nav_a]:min-w-11 [&_nav_a]:items-center [&_nav_button]:size-11">
      <Breadcrumbs items={crumbs} />
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <h1 ref={heading} tabIndex={-1} className="min-w-0 text-headline font-semibold text-balance"><bdi>{title}</bdi></h1>
        <span className="inline-flex min-w-0 items-center gap-2 text-control text-ink-2">
          <Icon name="database" />
          <span className="sr-only">{t('editor.database')}</span>
          <bdi className="min-w-0">{access.database.name}</bdi>
        </span>
      </div>
    </header>
  );
}

function Review({ access, route, source }: Scope & { source: Extract<CatalogContent, { kind: 'edit' }> }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  if (!access.admin) return <Missing />;
  function done(model: Model | null) {
    if (accessDenied() || currentAccessKey(client) !== access.identity) return;
    // A model review can invalidate multiple metric placements. The receipt contains no widget ids.
    if (source.model) {
      client.removeQueries({ queryKey: ['widgets'], type: 'inactive' });
      client.removeQueries({ queryKey: ['dashboards'], type: 'inactive' });
    }
    const next = model?.active && model.project_id === route.projectId && model.question_id === source.questionId
      ? { modelId: model.id } : {};
    void navigate(catalogPath(route, next), { replace: true });
  }
  const cancel = source.model ? catalogPath(route, { modelId: source.model.id }) : questionPath(source.questionId);
  return (
    <ModelEditor projectId={route.projectId} folderId={route.folderId} model={source.model}
      questionId={source.questionId} onDone={done} onCancel={() => void navigate(cancel, { replace: true })} />
  );
}

function Tasks({ route }: { route: CatalogRoute }) {
  const item = 'inline-flex min-h-11 min-w-11 flex-auto items-center justify-center rounded-sm px-3 py-2 text-center text-control font-medium';
  return (
    <nav aria-label={t('catalogHome.title')} className="flex w-fit max-w-full flex-wrap gap-1 rounded-md border border-seam bg-panel p-1 max-phone:w-full">
      {[false, true].map((metrics) => {
        const label = t(metrics ? 'catalogHome.metrics' : 'catalogHome.questions');
        return Boolean(route.metrics) === metrics ? (
          <span key={label} aria-current="page" className={`${item} bg-panel-2 text-ink ring-1 ring-seam-strong ring-inset`}>
            {label}
          </span>
        ) : (
          <Link key={label} to={catalogPath(route, { modelId: route.modelId, metrics })}
            className={`${item} text-ink-2 no-underline hover:bg-panel-2`}>{label}</Link>
        );
      })}
    </nav>
  );
}

function ModelList({ route, models, admin }: { route: CatalogRoute; models: Model[]; admin: boolean }) {
  const [text, setText] = useState('');
  const search = useRef<HTMLInputElement>(null);
  const canReturn = useOutletContext<boolean>();
  const navigate = useNavigate();
  const term = text.trim().toLocaleLowerCase();
  const shown = models.filter(({ definition: { name, description } }) =>
    !term || `${name} ${description}`.toLocaleLowerCase().includes(term));
  if (!models.length) {
    const builder = `/questions/new?folder=${String(route.folderId)}&database=${String(route.projectId)}`;
    return (
      <div className="flex flex-col items-start gap-3 rounded-md border border-seam bg-panel p-4">
        <p role="status">{t(admin ? 'catalogHome.emptyAdmin' : 'catalogHome.empty')}</p>
        {canReturn && !admin ? (
          <Button className={action} onClick={() => void navigate(-1)}>{t('catalogHome.builder')}</Button>
        ) : (
          <Link to={admin ? `/folders/${String(route.folderId)}` : builder} className={`${buttonClass()} ${action} no-underline`}>
            {t(admin ? 'catalogHome.folder' : 'catalogHome.builder')}
          </Link>
        )}
      </div>
    );
  }
  return (
    <>
      <Tasks route={route} />
      <p>{t(route.metrics ? 'catalogHome.forMetrics' : 'catalogHome.forQuestions')}</p>
      <label className="flex min-w-0 flex-col gap-1 text-control font-medium">
        {t('catalogHome.search')}
        <input type="search" ref={search} value={text} dir="auto" className={`${inputClass} min-h-11! min-w-0`}
          onChange={(event) => setText(event.target.value)} />
      </label>
      {shown.length === 0 ? (
        <div className="flex flex-wrap items-center gap-3">
          <p role="status">{t('catalogHome.noMatches')}</p>
          <Button className={action} onClick={() => { setText(''); search.current?.focus(); }}>{t('explorer.clear_search')}</Button>
        </div>
      ) : (
        <ul className="divide-y divide-seam rounded-md border border-seam bg-panel">
          {shown.map((model) => <ModelRow key={model.id} route={route} model={model} />)}
        </ul>
      )}
    </>
  );
}

function ModelRow({ route, model }: { route: CatalogRoute; model: Model }) {
  const target = model.active ? { modelId: model.id, metrics: route.metrics } : { questionId: model.question_id };
  return (
    <li>
      <Link to={catalogPath(route, target)}
        className="flex min-h-11 min-w-0 items-center gap-3 p-4 text-ink no-underline hover:bg-panel-2 max-phone:p-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 className="text-title font-semibold text-accent-text"><bdi>{model.definition.name}</bdi></h2>
          {model.active
            ? <p className="text-ink-2"><bdi>{model.definition.description}</bdi></p>
            : <p>{t('catalogHome.stopped')} · {t('catalogHome.review')}</p>}
        </div>
        <Icon name="chevronForward" className="text-ink-2 rtl:-scale-x-100" />
      </Link>
    </li>
  );
}

function SelectedModel({ route, model, admin }: { route: CatalogRoute; model: Model; admin: boolean }) {
  const { description, grain, fields } = model.definition;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium">{t(model.active ? 'catalogHome.published' : 'catalogHome.stopped')}</p>
        {admin && (
          <Link className={`${buttonClass()} ${action} no-underline`} to={catalogPath(route, { questionId: model.question_id })}>
            {t('catalogHome.review')}
          </Link>
        )}
      </div>
      {model.active ? (
        <>
          <div className="flex min-w-0 flex-col gap-1 text-ink-2">
            <p><bdi>{description}</bdi></p>
            <p><span className="font-medium">{t('catalogHome.grain')}</span> · <bdi>{grain}</bdi></p>
            {fields.length > 0 && <ApprovedFields fields={fields} />}
          </div>
          <Tasks route={route} />
          {route.metrics
            ? <Metrics model={model} folderId={route.folderId} admin={admin} />
            : <DerivedQuestions model={model} folderId={route.folderId} />}
        </>
      ) : <p role="status">{t('catalogHome.stoppedHint')}</p>}
    </>
  );
}

function ApprovedFields({ fields }: { fields: ModelField[] }) {
  return (
    <details>
      <summary className="min-h-11 cursor-pointer py-2 text-control font-medium text-accent-text">
        {t('catalogHome.fields')}
      </summary>
      <ul className="divide-y divide-seam rounded-md border border-seam bg-panel">
        {fields.map(({ key, label, description, meaning, unit }) => (
          <li key={key} className="p-3">
            <span className="font-medium text-ink"><bdi>{label}</bdi></span> · {t(`catalogHome.${meaning}`)}
            {unit && <> · <bdi>{unit === 'riyal' || unit === 'halala' ? t(`catalogHome.${unit}`) : unit}</bdi></>}
            <p><bdi>{description}</bdi></p>
          </li>
        ))}
      </ul>
    </details>
  );
}
