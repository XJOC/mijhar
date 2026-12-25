import { useEffect, useSyncExternalStore } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';

import { ApiError } from '../../../api/client';
import { canRetry, readErrorMessage } from '../../../api/errors';
import { accessDenied, accessKey, subscribeAccess } from '../../../api/session';
import type { DashboardView, FilterValues, RowsRequest, Widget } from '../../../api/types';
import { Button, buttonClass } from '../../../components/Button';
import { t } from '../../../i18n';
import { useMe } from '../../auth/useMe';
import { isQueryCard } from '../cardKind';
import { cardEditorPath } from '../cardTools';
import { fill } from '../drill';
import { readFilterValues } from '../filters';
import { linkedPair } from '../linkedFilters';
import { boardPath, readRowsClick, readRowsState, type RowsState as Jump } from '../rowsLink';
import { clickedLabel, filtersInForce, markText, valueText } from '../rowsText';
import { lostProof } from '../useLinkedBatch';
import { useRows } from '../useRows';
import { LinkedRowsGate, type RowsProof } from './LinkedRowsGate';
import { RowsHeader } from './RowsHeader';
import { RowsLoading, RowsTable } from './RowsPanel';
import { RowsScope } from './RowsScope';
import { RowsState } from './RowsState';

const PAGE = 'h-full overflow-auto px-6 pt-4.5 pb-6 max-phone:h-auto max-phone:overflow-visible max-phone:px-3.5 max-phone:pt-3.5';

function BackAction({ to }: { to: string }) {
  return (
    <Link to={to} className={`${buttonClass()} no-underline`}>
      {t('rows.back')}
    </Link>
  );
}

/** What the page shows in place of the table when the rows did not come. */
function Failure({ error, board, editTo, onRetry }: { error: unknown; board: string; editTo: string | undefined; onRetry: () => void }) {
  const status = error instanceof ApiError ? error.status : null;
  if (status === 403) {
    return <RowsState title={t('rows.forbidden_title')} body={t('rows.forbidden_body')} actions={<BackAction to={board} />} />;
  }
  if (status === 404) {
    return <RowsState title={t('rows.gone_title')} body={t('rows.gone_body')} actions={<BackAction to={board} />} />;
  }
  return (
    <RowsState
      alert
      title={t('rows.error_title')}
      body={readErrorMessage(error)}
      actions={
        <>
          {canRetry(error) && <Button onClick={onRetry}>{t('action.retry')}</Button>}
          {editTo !== undefined && (
            <Link to={editTo} className={`${buttonClass()} no-underline`}>
              {t('rows.open_editor')}
            </Link>
          )}
          <BackAction to={board} />
        </>
      }
    />
  );
}

function Empty({ value, board }: { value: string; board: string }) {
  return (
    <RowsState
      title={fill(t('rows.empty_title'), { value })}
      body={t('rows.empty_body')}
      actions={<BackAction to={board} />}
    />
  );
}

export function RowsScreen({ dashboard }: { dashboard: DashboardView }) {
  const [params] = useSearchParams();
  const location = useLocation();
  const me = useMe();
  const board = `/dashboards/${String(dashboard.id)}`;
  const denied = useSyncExternalStore(subscribeAccess, accessDenied, accessDenied);
  const access = me.isSuccess && me.data.access_revision && !denied ? accessKey(me.data) : undefined;
  const jump = access ? readRowsState(location.state, access) : undefined;
  const click = readRowsClick(params);
  const card = dashboard.widgets.find((one) => one.id === click?.card);
  const actions = <BackAction to={board} />;

  let body;
  if (!access || jump === undefined) {
    body = <RowsState title={t('rows.forbidden_title')} body={t('rows.forbidden_body')} actions={actions} />;
  } else if (me.fetchStatus !== 'idle') {
    body = <RowsLoading />;
  } else if (!click) {
    body = <RowsState title={t('rows.bad_link_title')} body={t('rows.bad_link_body')} actions={actions} />;
  } else if (!card || !isQueryCard(card) || !card.rows) {
    body = <RowsState title={t('rows.gone_title')} body={t('rows.gone_body')} actions={actions} />;
  } else {
    const pair = linkedPair(dashboard.filters);
    const input = readFilterValues(dashboard.filters, params);
    const props = { dashboard, board, card, jump, mark: { by: { column: click.column, value: click.value }, ...(click.split !== undefined && { split: click.split }) } };
    body = pair === undefined ? <RowsContent {...props} applied={input} /> : (
      <LinkedRowsGate dashboard={dashboard} access={access} pair={pair} board={board} input={input}>
        {(applied, proof) => <RowsContent {...props} applied={applied} proof={proof} />}
      </LinkedRowsGate>
    );
  }
  return <div className={PAGE}>{body}</div>;
}

interface RowsContentProps {
  dashboard: DashboardView;
  board: string;
  card: Widget;
  jump: Jump | null;
  mark: Pick<RowsRequest, 'by' | 'split'>;
  applied: FilterValues;
  proof?: RowsProof;
}

function RowsContent({ dashboard, board, card, jump, mark, applied, proof }: RowsContentProps) {
  const rows = useRows(card.id, applied, mark, true);
  const renew = rows.isFetchedAfterMount && lostProof(rows.error) ? proof?.onConflict : undefined;
  useEffect(() => {
    renew?.();
  }, [renew]);
  // The rows key predates linked filters and does not identify the proof or the viewer.
  if (proof && (renew || !rows.isFetchedAfterMount || rows.fetchStatus !== 'idle')) return <RowsLoading />;
  if (rows.isError) {
    const editable = dashboard.can_build && dashboard.lock === null && card.locked !== true;
    return <Failure error={rows.error} board={board} editTo={editable ? cardEditorPath(card) : undefined} onRetry={() => void rows.refetch()} />;
  }
  if (!rows.isSuccess) return <RowsLoading />;

  const clicked = mark.split === undefined ? [mark.by] : [mark.by, mark.split];
  const hasRows = rows.data.rows.length > 0;
  return (
    <>
      <RowsHeader
        dashboard={dashboard}
        card={card}
        jump={jump}
        mark={mark}
        applied={applied}
        hasRows={hasRows}
        refreshing={rows.isFetching}
        onRefresh={() => void rows.refetch()}
      />
      <RowsScope
        clicked={clicked.map(({ column, value }) => ({ label: clickedLabel(column, dashboard.filters), text: valueText(value) }))}
        filters={filtersInForce(dashboard.filters, proof?.labels ?? applied)}
      />
      {hasRows ? (
        <RowsTable result={rows.data} clicked={clicked.map(({ column }) => column)} readAt={rows.dataUpdatedAt} />
      ) : (
        <Empty value={markText({ value: mark.by.value, split: mark.split })} board={boardPath(dashboard.id, dashboard.filters, applied)} />
      )}
    </>
  );
}
