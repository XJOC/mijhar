import { useMutation } from '@tanstack/react-query';
import { useLayoutEffect, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';

import type { DashboardView, FilterValues, RowsRequest, Widget } from '../../../api/types';
import { Breadcrumbs } from '../../../components/Breadcrumbs';
import { WAITING } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { t } from '../../../i18n';
import { useDashboardCrumbs } from '../../workspace/useDashboardCrumbs';
import { ActionWords } from '../ActionWords';
import { NAME_ROOM, NAMED_ACTION, NAMED_ACTIONS } from '../cardTools';
import { fill } from '../drill';
import { exportRowsCsv } from '../exportCsv';
import { ExportNotice } from '../ExportNotice';
import { copyPageLink } from '../pageLink';
import { RefreshAction } from '../RefreshAction';
import { boardPath, type RowsState } from '../rowsLink';
import { markText } from '../rowsText';

/** Back goes to the previous page when that was the board, so the mark's place and focus return; else to the board by address. */
function BackLink({ to, fromBoard }: { to: string; fromBoard: boolean }) {
  const navigate = useNavigate();
  return (
    <Link
      to={to}
      aria-label={t('rows.back')}
      onClick={(event) => {
        if (fromBoard) {
          event.preventDefault();
          void navigate(-1);
        }
      }}
      className={NAMED_ACTION}
    >
      <Icon name="chevronForward" className="ltr:-scale-x-100" />
      <ActionWords full={t('rows.back')} short={t('rows.short_back')} />
    </Link>
  );
}

interface RowsHeaderProps {
  dashboard: DashboardView;
  card: Pick<Widget, 'id' | 'title'>;
  jump: RowsState | null;
  mark: Pick<RowsRequest, 'by' | 'split'>;
  applied: FilterValues;
  /** The table has rows to refresh and to download. */
  hasRows: boolean;
  refreshing: boolean;
  onRefresh: () => void;
}

/** The breadcrumb, the headline that names the value, where it comes from, and the page's actions. */
export function RowsHeader({ dashboard, card, jump, mark, applied, hasRows, refreshing, onRefresh }: RowsHeaderProps) {
  const crumbs = useDashboardCrumbs(dashboard.id);
  const board = boardPath(dashboard.id, dashboard.filters, applied);
  const location = useLocation();
  const figure = jump?.figure ?? null;
  const download = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => download.current?.abort(), [location.key]);
  const csv = useMutation({
    mutationFn: async () => {
      if (!download.current) throw new Error('no card');
      return exportRowsCsv(card, applied, mark, download.current.signal);
    },
  });
  function startCsv() {
    if (csv.isPending) return;
    download.current?.abort();
    download.current = new AbortController();
    csv.mutate();
  }
  const source = fill(t(figure === null ? 'rows.source' : 'rows.source_figure'), { card: card.title, figure: figure ?? '' });

  return (
    <>
      <Breadcrumbs items={[...crumbs, { label: dashboard.title, to: board }, { label: t('rows.crumb') }]} />
      <div className="mt-2 flex flex-wrap items-start justify-between gap-x-5 gap-y-3">
        <div className={NAME_ROOM}>
          <h1 className="page-title wrap-anywhere">{fill(t('rows.title'), { value: markText({ value: mark.by.value, split: mark.split }) })}</h1>
          {source !== '' && <p className="mt-0.5 text-control text-muted text-pretty">{source}</p>}
        </div>
        <div role="group" aria-label={t('dashboard.actions')} data-many="" className={NAMED_ACTIONS}>
          <BackLink to={board} fromBoard={jump !== null} />
          <button type="button" aria-label={t('dashboard.copy_link')} title={t('dashboard.copy_link')} onClick={() => void copyPageLink()} className={NAMED_ACTION}>
            <Icon name="link" />
            <ActionWords full={t('question.copy_link')} short={t('question.short_link')} />
          </button>
          <RefreshAction at={null} covers={t('rows.refresh')} busy={refreshing} onRefresh={onRefresh} className={NAMED_ACTION} />
          <button type="button" onClick={startCsv} disabled={!hasRows} aria-disabled={csv.isPending} className={`${NAMED_ACTION} ${WAITING}`}>
            <Icon name="download" />
            {t('rows.csv')}
          </button>
        </div>
      </div>
      {csv.isPending && (
        <p role="status" className="mt-2 text-label text-up">
          {t('rows.csv_started')}
        </p>
      )}
      <ExportNotice exported={csv} />
    </>
  );
}
