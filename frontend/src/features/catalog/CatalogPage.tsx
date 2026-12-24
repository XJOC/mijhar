import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLayoutEffect, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';

import type { Model } from '../../api/catalogTypes';
import { ApiError } from '../../api/client';
import { accessDenied, currentAccessKey } from '../../api/session';
import { ErrorState, NotFound } from '../../components/ErrorState';
import { Skeleton, SkeletonBar } from '../../components/Skeleton';
import { t } from '../../i18n';
import { useMe } from '../auth/useMe';
import { questionPath } from '../questions/path';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { catalogQuery, watchSourceLoss, type CatalogContent } from './catalogData';
import { CatalogHead, type Scope } from './catalogParts';
import { catalogAccess, catalogPath, readCatalogRoute, type CatalogRoute } from './catalogRoute';
import { ModelEditor } from './ModelEditor';
import { ModelList, ModelSkeletons } from './ModelList';
import { ModelPage } from './ModelPage';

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

function Loading({ route }: { route: CatalogRoute }) {
  return (
    <>
      <SkeletonBar className="h-4 w-44" />
      <SkeletonBar className="mt-3 mb-8 h-9 w-72 max-w-full" />
      {route.modelId === undefined && route.questionId === undefined ? <ModelSkeletons /> : <Skeleton lines={5} />}
    </>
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
  if (query.isPending || query.fetchStatus !== 'idle') return <Loading route={route} />;
  if (query.isError) return <Failure query={query} />;
  const content = query.data;
  if (!content) return <Missing />;
  return (
    <div className="min-w-0 text-body wrap-anywhere">
      {content.kind === 'edit' ? (
        <Review access={access} route={route} source={content} />
      ) : content.kind === 'list' ? (
        <ModelList access={access} route={route} models={content.models} />
      ) : (
        <ModelPage access={access} route={route} model={content.model} />
      )}
    </div>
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
    <div className="max-w-5xl">
      <CatalogHead access={access} route={route} name={source.title} />
      <div className="mt-5">
        <ModelEditor projectId={route.projectId} folderId={route.folderId} model={source.model}
          questionId={source.questionId} onDone={done} onCancel={() => void navigate(cancel, { replace: true })} />
      </div>
    </div>
  );
}
