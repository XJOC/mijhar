import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';

import type { DashboardView, FilterValues, Tab } from '../../api/types';
import { Breadcrumbs } from '../../components/Breadcrumbs';
import { Button, buttonClass, IconButton } from '../../components/Button';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { ExportPanel } from '../export/ExportPanel';
import { ReceiptStrip } from '../export/ReceiptStrip';
import { filtersSummary } from '../export/summary';
import { useDashboardExport } from '../export/useDashboardExport';
import { DashboardMenu, DashboardStar } from '../browse/DashboardTitleControls';
import { MenuRow } from '../browse/RowMenu';
import { useDashboardCrumbs } from '../workspace/useDashboardCrumbs';
import { isPrivateCard } from './AnalyticCard';
import { isQueryCard } from './cardKind';
import type { ArrangeTarget } from './arrange/useArrangeEntry';
import { downloadDashboardYaml } from './exportYaml';
import { LockButton, LockLine } from './Lock';
import { ReportsMenuItem } from './ReportsMenuItem';
import { PublicTag } from './share/PublicTag';
import { SharePanel } from './share/SharePanel';
import { hasTabs, openTabLink } from './tabs';

// The current address already includes the applied filters.
function useCopyLink(tab: Tab | null) {
  const [notice, setNotice] = useState<{ text: string; failed: boolean } | null>(null);
  useEffect(() => {
    if (notice === null) return;
    const timeout = window.setTimeout(() => setNotice(null), 4000);
    return () => window.clearTimeout(timeout);
  }, [notice]);
  async function copy() {
    try {
      const url = window.location.href;
      await navigator.clipboard.writeText(tab === null ? url : openTabLink(url, tab));
      const text = tab === null ? t('dashboard.link_copied') : t('tabs.link_copied').replace('{name}', tab.name);
      setNotice({ text, failed: false });
    } catch {
      setNotice({ text: t('share.copy_failed'), failed: true });
    }
  }
  return {
    item: { label: t('dashboard.copy_link'), icon: 'link' as const, run: () => void copy() },
    notice: (
      <span role="status" className={`self-center text-label empty:absolute ${notice?.failed === true ? 'text-down' : 'text-up'}`}>
        {notice?.text}
      </span>
    ),
  };
}

/** "تعديل", or its lock on a dashboard that holds a builder. Not on phones. */
function EditAction({ dashboard, tab }: { dashboard: DashboardView; tab: Tab | null }) {
  if (dashboard.lock !== null) {
    return (
      <LockButton reason={t('lock.dashboard')} className={`${buttonClass()} text-muted max-phone:hidden`}>
        {t('dashboard.edit')}
      </LockButton>
    );
  }
  return (
    <Link to={`/dashboards/${String(dashboard.id)}/edit${tab === null ? '' : `?tab=${String(tab.id)}`}`} className={`${buttonClass()} no-underline max-phone:hidden`}>
      <Icon name="build" />
      {t('dashboard.edit')}
    </Link>
  );
}

interface HeaderProps {
  dashboard: DashboardView;
  /** Sharing, reports and public links are the admin's; building is the dashboard's `can_build`. */
  admin: boolean;
  /** The applied filter values, which an export carries. */
  applied: FilterValues;
  /** The open tab; null on a dashboard without tabs. */
  tab: Tab | null;
  /** The cards on show run queries, so there is something to refresh. */
  canRefresh: boolean;
  /** An arrangement was just saved, so the row says so. */
  saved: boolean;
  /** Opens arrange mode. */
  onArrange: (target: ArrangeTarget) => void;
}

interface ActionsProps extends HeaderProps {
  privateBoard: boolean;
  exporter: ReturnType<typeof useDashboardExport>;
  shareOpen: boolean;
  onShareOpen: (open: boolean) => void;
}

/** Keep actions on the current board ahead of export and public sharing. */
function HeaderActions({ dashboard, admin, tab, canRefresh, applied, saved, onArrange, exporter, shareOpen, onShareOpen, privateBoard }: ActionsProps) {
  const queryClient = useQueryClient();
  const copy = useCopyLink(tab);
  const navigate = useNavigate();
  const matchLayouts = () => void navigate(`/settings/metabase-layouts?dashboard=${String(dashboard.id)}`);
  const canReport = !privateBoard && dashboard.widgets.some(widget => isQueryCard(widget) && !widget.visual_config.pivot_levels);
  return (
    <div role="group" aria-label={t('dashboard.actions')} className="flex flex-wrap items-center gap-1.5 max-phone:gap-1 [&>div>button[aria-haspopup=dialog]]:border-transparent [&>div>button[aria-haspopup=dialog]]:text-ink-2">
      <span role="status" className="self-center text-label text-up empty:absolute">
        {saved ? t('arrange.saved') : ''}
      </span>
      {copy.notice}
      {dashboard.can_build && <EditAction dashboard={dashboard} tab={tab} />}
      {dashboard.can_build && dashboard.lock === null && (
        <Button aria-label={t('arrange.menu')} title={t('arrange.menu')} onClick={() => onArrange('board')}>
          <Icon name="grid" />
          {t('arrange.quick')}
        </Button>
      )}
      {canRefresh && (
        // Only the open tab's cards are mounted, so only they refetch; the other tabs' results
        // are marked old and run again when their tab is next opened.
        <IconButton
          label={tab === null ? t('dashboard.refresh_all') : t('tabs.refresh')}
          onClick={() => void queryClient.invalidateQueries({ queryKey: ['widgets'] })}
        >
          <Icon name="refresh" />
        </IconButton>
      )}
      {!dashboard.can_build && (
        <button type="button" onClick={copy.item.run} className={`${buttonClass()} border-transparent`}>
          <Icon name="link" />
          <span className="max-phone:sr-only">{copy.item.label}</span>
        </button>
      )}
      {!privateBoard && <ExportPanel dashboard={dashboard} openTab={tab} applied={applied} busy={exporter.state.phase === 'running'} onStart={exporter.start} />}
      {admin && !privateBoard && <SharePanel dashboard={dashboard} applied={applied} open={shareOpen} onOpenChange={onShareOpen} />}
      {dashboard.can_build && (
        <DashboardMenu
          dashboard={dashboard}
          leading={(close) => (
            <>
              <MenuRow close={close} item={copy.item} />
              {admin && (
                <>
                  <MenuRow close={close} item={{ label: t('layouts.title'), icon: 'grid', run: matchLayouts }} />
                  {canReport && <ReportsMenuItem dashboard={dashboard} applied={applied} close={close} />}
                  {!privateBoard && <MenuRow close={close} item={{ label: t('dashboard.download_yaml'), icon: 'download', run: () => void downloadDashboardYaml(dashboard, queryClient).catch(() => undefined) }} />}
                </>
              )}
            </>
          )}
          onArrange={() => onArrange('map')}
        />
      )}
    </div>
  );
}

/** Where the dashboard sits, its title and description, and what can be done to all of it. */
export function DashboardHeader(props: HeaderProps) {
  const privateBoard = props.dashboard.widgets.some(isPrivateCard);
  // Changing eligibility unmounts any open share panel and cancels the previous export and its retry.
  return <BoardHeader key={privateBoard ? 'private' : 'regular'} {...props} privateBoard={privateBoard} />;
}

function BoardHeader(props: HeaderProps & { privateBoard: boolean }) {
  const { dashboard, admin, tab, applied, privateBoard } = props;
  const crumbs = useDashboardCrumbs(dashboard.id);
  const exporter = useDashboardExport(dashboard, applied, tab);
  const [shareOpen, setShareOpen] = useState(false);
  return (
    <>
      <Breadcrumbs items={crumbs} />
      <div className="mt-2 flex flex-wrap items-start justify-between gap-x-5 gap-y-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="min-w-0 text-board-title font-semibold text-balance wrap-anywhere max-phone:text-headline">{dashboard.title}</h1>
            <DashboardStar dashboard={dashboard} />
            {admin && !privateBoard && <PublicTag dashboardId={dashboard.id} onOpen={() => setShareOpen(true)} />}
          </div>
          {dashboard.description !== '' && (
            <p className="mt-1 text-label text-muted text-pretty">{dashboard.description}</p>
          )}
        </div>
        <HeaderActions {...props} exporter={exporter} shareOpen={shareOpen} onShareOpen={setShareOpen} />
      </div>
      {dashboard.lock !== null && <LockLine className="mt-3">{t('lock.dashboard')}</LockLine>}
      {!privateBoard && (
        <ReceiptStrip
          state={exporter.state}
          format={exporter.format}
          filters={filtersSummary(dashboard.filters, applied)}
          tabbed={hasTabs(dashboard.tabs)}
          tab={exporter.covered}
          onCancel={exporter.cancel}
          onRebuild={exporter.retry}
          onClose={exporter.dismiss}
        />
      )}
    </>
  );
}
