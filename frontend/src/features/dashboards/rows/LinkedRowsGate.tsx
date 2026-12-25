import { Fragment, useCallback, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';

import type { DashboardView, FilterValues } from '../../../api/types';
import { Button, buttonClass } from '../../../components/Button';
import { t } from '../../../i18n';
import { member, resolveLinked, type LinkedPair } from '../linkedFilters';
import { CLICK_NAMES } from '../rowsLink';
import { useDashboard } from '../useDashboard';
import { useFilterValues } from '../useFilterValues';
import { lostProof } from '../useLinkedBatch';
import { evidence } from '../useLinkedFilters';
import { RowsLoading } from './RowsPanel';
import { RowsState } from './RowsState';

export type RowsProof = {
  labels: FilterValues;
  onConflict?: () => void;
};

type CheckProps = {
  pair: LinkedPair;
  board: string;
  input: FilterValues;
  children: (applied: FilterValues, proof: RowsProof) => ReactNode;
};

const ACTION = 'min-h-11 h-auto! whitespace-normal! wrap-anywhere py-2';

function Blocked({ board, message, retry }: { board: string; message: string; retry?: () => void }) {
  return (
    <RowsState
      alert
      title={t('rowsGate.blocked')}
      body={message}
      actions={
        <>
          {retry && <Button variant="primary" className={ACTION} onClick={retry}>{t('action.retry')}</Button>}
          <Link to={board} className={`${buttonClass(retry ? 'secondary' : 'primary')} ${ACTION} no-underline`}>
            {t('rows.back')}
          </Link>
        </>
      }
    />
  );
}

function Checking() {
  return (
    <>
      <p role="status" className="mb-3 text-control">{t('rowsGate.checking')}</p>
      <div aria-hidden="true"><RowsLoading /></div>
    </>
  );
}

// A new key forces a fresh proof even when the server replies within the same millisecond.
function useRecovery(scope: string) {
  const [attempt, setAttempt] = useState({ parent: 0, rows: 0, blocked: false });
  const base = attempt.parent ? JSON.stringify([scope, 'parent', attempt.parent]) : scope;
  const last = attempt.rows ? JSON.stringify([base, 'rows', attempt.rows]) : base;
  const onConflict = useCallback(() => {
    setAttempt(current => current.rows ? { ...current, blocked: true } : { ...current, rows: 1 });
  }, []);
  const retryParent = () => setAttempt({ ...attempt, parent: attempt.parent + 1 });
  const retryRows = () => setAttempt({ ...attempt, rows: attempt.rows + 1, blocked: false });
  return { base, last, attempt, onConflict, retryParent, retryRows };
}

function Check({ id, scope, pair, board, input, children }: CheckProps & { id: number; scope: string }) {
  const owner = { kind: 'dashboards', id } as const;
  const region = input[pair.parent.name]?.[0];
  const city = input[pair.child.name]?.[0];
  const [revoked, setRevoked] = useState(false);
  const recovery = useRecovery(scope);
  const parentScope = city ? recovery.base : recovery.last;
  const parent = useFilterValues(owner, pair.parent.name, Boolean(region), { scope: revoked ? '' : parentScope });
  const parents = evidence(parent);
  const verified = member(parents, region);
  const child = useFilterValues(owner, pair.child.name, Boolean(city), {
    scope: revoked ? '' : recovery.last, parent: verified?.value ?? null, parentUpdatedAt: parent.dataUpdatedAt,
  });
  const result = resolveLinked(pair, input, parents, evidence(child));
  // Releasing both observers discards the parent too, even when only the child was denied.
  if (revoked || result.problem === 'denied') {
    if (!revoked) setRevoked(true);
    return <Blocked board={board} message={t('filterView.denied')} />;
  }
  if (recovery.attempt.blocked) return <Blocked board={board} message={t('filterView.expired')} retry={recovery.retryRows} />;
  if (result.problem === 'checking') return <Checking />;
  if (result.level === 'child' && lostProof(child.error)) {
    if (recovery.attempt.parent) return <Blocked board={board} message={t('filterView.expired')} retry={recovery.retryParent} />;
    recovery.retryParent();
    return <Checking />;
  }
  if (result.problem === 'failed' || result.problem === 'cut') {
    const retry = result.level === 'parent' ? parent.refetch : child.refetch;
    const message = result.problem === 'cut' ? t('filterView.cut') : t('rowsGate.failed');
    return <Blocked board={board} message={message} retry={() => void retry({ cancelRefetch: false })} />;
  }
  // Unlike an editable board, a rows link must never silently lose a condition.
  if (!result.applied || result.removed) return <Blocked board={board} message={t('rowsGate.review')} />;
  const labels = { ...result.applied };
  if (result.parent) labels[pair.parent.name] = [result.parent.label];
  if (result.child) labels[pair.child.name] = [result.child.label];
  const proof = { labels, onConflict: verified ? recovery.onConflict : undefined };
  return <Fragment key={`${parent.dataUpdatedAt}:${child.dataUpdatedAt}`}>{children(result.applied, proof)}</Fragment>;
}

type GateProps = Omit<CheckProps, 'pair'> & { dashboard: DashboardView; access: string; pair: LinkedPair | null };

export function LinkedRowsGate({ dashboard, access, pair, ...props }: GateProps) {
  const definition = useDashboard(dashboard.id, false);
  const location = useLocation();
  // The click overwrites these parameters in rowsPath, so the original selection is ambiguous.
  if (!pair || dashboard.filters.some(({ name }) => CLICK_NAMES.includes(name))) {
    return <Blocked board={props.board} message={t('rowsGate.review')} />;
  }
  if (definition.isError) return <Blocked board={props.board} message={t('filterView.denied')} />;
  if (definition.fetchStatus !== 'idle') return <Checking />;
  const scope = JSON.stringify([access, dashboard.id, definition.dataUpdatedAt, pair.parent.values_query?.project_id, pair.parent.name, pair.child.name]);
  return <Check key={scope + location.key} id={dashboard.id} scope={scope} pair={pair} {...props} />;
}
