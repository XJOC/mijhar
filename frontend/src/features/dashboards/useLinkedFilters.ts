import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router';

import { ApiError } from '../../api/client';
import { isForbidden, isUnauthenticated } from '../../api/errors';
import type { DashboardView, FilterValues } from '../../api/types';
import { readFilterValues, writeFilterValues } from './filters';
import { linkedAddress, member, resolveLinked, type Level, type LinkedPair, type ListEvidence } from './linkedFilters';
import { filterValuesKey, LinkedListTruncatedError, useFilterValues, type FilterOwner, type FilterValuesQuery, type LinkedValues } from './useFilterValues';
import { lostProof, useLinkedBatch } from './useLinkedBatch';
import { sameSelection } from './valueSelection';

type Edit = {
  entry: string;
  pending?: FilterValues;
  draft?: FilterValues;
  open?: Level;
  removed?: boolean;
};

export function evidence(query: FilterValuesQuery): ListEvidence {
  if (isForbidden(query.error) || isUnauthenticated(query.error) || (query.error instanceof ApiError && query.error.status === 404)) {
    return { kind: 'denied' };
  }
  if (query.fetchStatus !== 'idle' || query.isPending) return { kind: 'checking' };
  // Partial responses have no server-side membership proof.
  if (query.error instanceof LinkedListTruncatedError) return { kind: 'cut' };
  if (query.isError || !query.data.ok) return { kind: 'failed' };
  if (query.isStale) return { kind: 'checking' };
  return { kind: 'list', list: query.data.list };
}

function useList(owner: FilterOwner, name: string, enabled: boolean, linked: LinkedValues) {
  const client = useQueryClient();
  // Toggling a panel must not turn an error into an automatic retry.
  const failed = client.getQueryState(filterValuesKey(owner, name, linked))?.status === 'error';
  return useFilterValues(owner, name, enabled && !failed, linked);
}

function useLists(id: number, pair: LinkedPair, access: string, input: FilterValues, edit: Edit) {
  const [proof, setProof] = useState<{ version: number; renewedFor?: string; revoked?: boolean }>({ version: 0 });
  const scope = proof.revoked ? '' : proof.version ? JSON.stringify([access, proof.version]) : access;
  const owner = { kind: 'dashboards', id } as const;
  const region = input[pair.parent.name]?.[0];
  const draftRegion = edit.draft?.[pair.parent.name]?.[0];
  const needsParent = Boolean(region || draftRegion || edit.open === 'parent');
  const parent = useList(owner, pair.parent.name, needsParent, { scope });
  const parents = evidence(parent);
  const current = member(parents, region);
  const draft = member(parents, draftRegion);
  const separate = edit.draft !== undefined && region !== draftRegion;
  const city = input[pair.child.name]?.[0];
  const draftCity = edit.draft?.[pair.child.name]?.[0];
  const requested = edit.open === 'child' || Boolean(draftCity);
  const parentUpdatedAt = parent.dataUpdatedAt;
  const child = useList(owner, pair.child.name, Boolean(city) || (!separate && requested), {
    scope, parent: current?.value ?? null, parentUpdatedAt,
  });
  // A draft can have a different parent without changing the cards or losing their proof.
  const preview = useList(owner, pair.child.name, separate && requested, {
    scope, parent: separate ? draft?.value ?? null : null, parentUpdatedAt,
  });
  const children = evidence(child);
  const result = resolveLinked(pair, input, parents, children);
  const shown = separate ? preview : child;
  const options = evidence(shown);
  const selection = edit.draft ? resolveLinked(pair, edit.draft, parents, options) : result;
  const denied = proof.revoked === true || result.problem === 'denied' || selection.problem === 'denied';
  function renewParent() {
    // Two replies can share a timestamp. Drop the failed child key even then.
    setProof({ version: proof.version + 1, renewedFor: edit.entry });
  }
  if (denied && !proof.revoked) setProof({ ...proof, revoked: true });
  if (!denied && proof.renewedFor !== edit.entry && (lostProof(child.error) || lostProof(shown.error))) renewParent();
  return { parent, child, parents, shown, options, result, selection, denied, renewParent };
}

function useAddress(dashboard: DashboardView, pair: LinkedPair) {
  const [params, setParams] = useSearchParams();
  const { key, state } = useLocation();
  const [edit, setEdit] = useState<Edit>({ entry: key });
  // Back and Forward take precedence even while a previous selection is resolving.
  const current = edit.entry === key ? edit : { entry: key };
  if (edit.entry !== key) setEdit(current);
  const address = useMemo(() => readFilterValues(dashboard.filters, params), [dashboard.filters, params]);
  const input = current.pending ?? address;

  function apply(values: FilterValues) {
    // Normalize clicks, explicit clears and empty fields exactly like an incoming link.
    const next = readFilterValues(dashboard.filters, writeFilterValues(dashboard.filters, values, params));
    if (!next[pair.parent.name]?.length) next[pair.child.name] = [];
    setEdit({ entry: key, pending: next, removed: current.removed && current.draft === values });
  }
  return { params, setParams, edit: current, setEdit, input, apply, removed: state?.linkedRemoved === true };
}

function useCommit(
  { params, setParams, edit }: ReturnType<typeof useAddress>,
  { result, denied }: ReturnType<typeof useLists>,
  dashboard: DashboardView,
  pair: LinkedPair,
) {
  const written = useRef<string | null>(null);
  const values = denied ? null : result.applied;
  const fields = edit.pending ? dashboard.filters : [pair.parent, pair.child];
  const target = values && linkedAddress(fields, values, params);
  const writing = target !== null && target !== params;
  useEffect(() => {
    if (!writing) {
      written.current = null;
      return;
    }
    const operation = JSON.stringify([edit.entry, target.toString()]);
    if (written.current === operation) return;
    written.current = operation;
    setParams(target, {
      replace: !edit.pending,
      preventScrollReset: true,
      state: result.removed || edit.removed ? { linkedRemoved: true } : null,
    });
  }, [writing, target, edit.entry, edit.pending, edit.removed, setParams, result.removed]);
  // Copy, drill and export read the address too. Wait for the router to commit.
  return writing ? null : values;
}

export function useLinkedFilters(dashboard: DashboardView, pair: LinkedPair, scope: string) {
  const address = useAddress(dashboard, pair);
  const { edit, setEdit, input } = address;
  const lists = useLists(dashboard.id, pair, scope, input, edit);
  const values = useCommit(address, lists, dashboard, pair);
  const batch = useLinkedBatch(dashboard, edit.entry, values, lists);
  const { selection, result, shown, parent, child, denied } = lists;
  const status = result.problem && edit.draft ? result : selection;
  const activeChild = status === result ? child : shown;
  const draft = edit.draft;
  // A rejected mark can leave the URL unchanged. Discard its key even without a router transition.
  if (draft && selection.removed && selection.applied) setEdit({ ...edit, draft: selection.applied, removed: true });
  else if (edit.pending && result.removed && values) setEdit({ entry: edit.entry, removed: true });

  function apply(values: FilterValues) {
    // A disabled observer still receives the response. Clearing during a parent request must retire its key.
    if (!values[pair.parent.name]?.length && parent.isFetching) lists.renewParent();
    address.apply(values);
  }
  function fromMark(next: FilterValues) {
    if (!draft) return apply(next);
    const merged = { ...draft };
    for (const [name, items] of Object.entries(next)) {
      if (!sameSelection(items, input[name] ?? [])) merged[name] = items;
    }
    change(merged);
  }

  function retry(level: Level) {
    const query = level === 'parent' ? parent : activeChild;
    if (level === 'child' && lostProof(query.error)) lists.renewParent();
    else void query.refetch({ cancelRefetch: false });
  }
  function change(next: FilterValues) {
    if (!next[pair.parent.name]?.length) next = { ...next, [pair.child.name]: [] };
    setEdit({ ...edit, draft: next, open: undefined, removed: false });
  }
  return {
    pair, apply, fromMark, input, change, denied, retry,
    applied: batch.blocked ? null : values,
    draft,
    cancel: () => setEdit({ entry: edit.entry }),
    open: edit.open,
    toggle: (open?: Level) => setEdit({ ...edit, open }),
    selection, status,
    removed: selection.removed || edit.removed || (!edit.pending && !edit.draft && address.removed),
    parent: { evidence: lists.parents, time: parent.dataUpdatedAt },
    child: { evidence: lists.options, time: shown.dataUpdatedAt },
    batch,
  };
}

export type LinkedFilters = ReturnType<typeof useLinkedFilters>;
