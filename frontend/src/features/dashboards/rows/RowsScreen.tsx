import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router';

import { ApiError } from '../../../api/client';
import { canRetry, errorMessage } from '../../../api/errors';
import type { DashboardView, QueryResult } from '../../../api/types';
import { Button, buttonClass } from '../../../components/Button';
import { t } from '../../../i18n';
import { isQueryCard } from '../cardKind';
import { cardEditorPath } from '../cardTools';
import { fill } from '../drill';
import { readFilterValues } from '../filters';
import { boardPath, readRowsClick } from '../rowsLink';
import { clickedLabel, filtersInForce } from '../rowsText';
import { useRows } from '../useRows';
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
      body={errorMessage(error)}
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

/**
 * The rows behind one mark (DESIGN.md, rows page): one request when the page
 * opens, with the dashboard's filters and the clicked value read from the
 * address. The five states take the table's place and leave the header and the
 * condition chips where they are.
 */
export function RowsScreen({ dashboard }: { dashboard: DashboardView }) {
  const [params] = useSearchParams();
  const click = readRowsClick(params);
  const applied = useMemo(() => readFilterValues(dashboard.filters, params), [dashboard.filters, params]);
  const widget = click === null ? undefined : dashboard.widgets.find((one) => one.id === click.card);
  const card = widget !== undefined && isQueryCard(widget) && widget.rows === true ? widget : null;
  const by = useMemo(() => (click === null ? null : { column: click.column, value: click.value }), [click]);
  const rows = useRows(card?.id ?? 0, applied, by ?? { column: '', value: '' }, card !== null && by !== null);
  const board = boardPath(dashboard.id, dashboard.filters, applied);
  const data: QueryResult | null = rows.isSuccess ? rows.data : null;

  let body = <RowsLoading />;
  if (click === null || by === null) {
    body = <RowsState title={t('rows.bad_link_title')} body={t('rows.bad_link_body')} actions={<BackAction to={board} />} />;
  } else if (card === null) {
    body = <RowsState title={t('rows.gone_title')} body={t('rows.gone_body')} actions={<BackAction to={board} />} />;
  } else if (rows.isError) {
    // The server says who builds here and what is locked against them.
    const editable = dashboard.can_build && dashboard.lock === null && card.locked !== true;
    body = <Failure error={rows.error} board={board} editTo={editable ? cardEditorPath(card) : undefined} onRetry={() => void rows.refetch()} />;
  } else if (data !== null && data.rows.length === 0) {
    body = <Empty value={by.value} board={board} />;
  } else if (data !== null) {
    body = <RowsTable result={data} clicked={by.column} readAt={rows.dataUpdatedAt} />;
  }

  return (
    <div className={PAGE}>
      <RowsHeader
        dashboard={dashboard}
        card={card}
        value={by === null ? null : by.value}
        by={by}
        applied={applied}
        hasRows={data !== null && data.rows.length > 0}
        refreshing={rows.isFetching}
        onRefresh={() => void rows.refetch()}
      />
      {by !== null && (
        <RowsScope
          clicked={{ label: clickedLabel(by.column, dashboard.filters), text: by.value }}
          filters={filtersInForce(dashboard.filters, applied)}
        />
      )}
      {body}
    </div>
  );
}
