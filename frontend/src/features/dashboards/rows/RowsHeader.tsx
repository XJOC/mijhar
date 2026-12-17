import { useMutation } from '@tanstack/react-query';
import { useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';

import type { DashboardView, FilterValues, RowsBy, Widget } from '../../../api/types';
import { Breadcrumbs } from '../../../components/Breadcrumbs';
import { buttonClass, IconButton } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { t } from '../../../i18n';
import { useDashboardCrumbs } from '../../workspace/useDashboardCrumbs';
import { fill } from '../drill';
import { exportRowsCsv } from '../exportCsv';
import { ExportNotice } from '../ExportNotice';
import { boardPath, type RowsState } from '../rowsLink';

// How long "copied" stays on the button.
const COPIED_MS = 2000;

function cameFromBoard(state: unknown): state is RowsState {
  return typeof state === 'object' && state !== null && 'figure' in state;
}

/** Back goes to the previous page when that was the board, so the mark's place and focus return; else to the board by address. */
function BackLink({ to }: { to: string }) {
  const navigate = useNavigate();
  const fromBoard = cameFromBoard(useLocation().state);
  return (
    <Link
      to={to}
      onClick={(event) => {
        if (fromBoard) {
          event.preventDefault();
          void navigate(-1);
        }
      }}
      className={`${buttonClass()} no-underline`}
    >
      {t('rows.back')}
    </Link>
  );
}

function CopyLink() {
  const [copied, setCopied] = useState(false);
  async function copy() {
    await navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    window.setTimeout(() => setCopied(false), COPIED_MS);
  }
  return (
    <button type="button" onClick={() => void copy()} className={buttonClass()}>
      <Icon name="link" />
      <span aria-live="polite">{copied ? t('dashboard.link_copied') : t('dashboard.copy_link')}</span>
    </button>
  );
}

interface RowsHeaderProps {
  dashboard: DashboardView;
  card: Pick<Widget, 'id' | 'title'> | null;
  /** The clicked value; the headline says it. Null when the link names nothing. */
  value: string | null;
  by: RowsBy | null;
  applied: FilterValues;
  /** The table has rows to refresh and to download. */
  hasRows: boolean;
  refreshing: boolean;
  onRefresh: () => void;
}

/** The breadcrumb, the headline that names the value, where it comes from, and the page's actions. */
export function RowsHeader({ dashboard, card, value, by, applied, hasRows, refreshing, onRefresh }: RowsHeaderProps) {
  const crumbs = useDashboardCrumbs(dashboard.id);
  const board = boardPath(dashboard.id, dashboard.filters, applied);
  const location = useLocation();
  const state: unknown = location.state;
  const figure = cameFromBoard(state) ? state.figure : null;
  const download = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => download.current?.abort(), [location.key]);
  const csv = useMutation({
    mutationFn: async () => {
      if (!card || !by || !download.current) throw new Error('no card');
      return exportRowsCsv(card, applied, by, download.current.signal);
    },
  });
  function startCsv() {
    download.current?.abort();
    download.current = new AbortController();
    csv.mutate();
  }
  const source = card === null ? '' : fill(t(figure === null ? 'rows.source' : 'rows.source_figure'), { card: card.title, figure: figure ?? '' });

  return (
    <>
      <Breadcrumbs items={[...crumbs, { label: dashboard.title, to: board }, { label: t('rows.crumb') }]} />
      <div className="mt-2 flex flex-wrap items-end justify-between gap-x-5 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-headline font-semibold text-balance">
            {value === null ? t('rows.crumb') : fill(t('rows.title'), { value })}
          </h1>
          {source !== '' && <p className="mt-0.5 text-control text-muted text-pretty">{source}</p>}
        </div>
        <div role="group" aria-label={t('dashboard.actions')} className="flex flex-wrap gap-2">
          <BackLink to={board} />
          <CopyLink />
          <IconButton label={t('rows.refresh')} onClick={onRefresh} disabled={refreshing || card === null}>
            <Icon name="refresh" />
          </IconButton>
          <button type="button" onClick={startCsv} disabled={!hasRows || csv.isPending} className={buttonClass()}>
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
