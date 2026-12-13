import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';

import type { DashboardView, FilterValues, Tab } from '../../api/types';
import { Breadcrumbs } from '../../components/Breadcrumbs';
import { buttonClass, IconButton } from '../../components/Button';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { ExportPanel } from '../export/ExportPanel';
import { ReceiptStrip } from '../export/ReceiptStrip';
import { filtersSummary } from '../export/summary';
import { useDashboardExport } from '../export/useDashboardExport';
import { DashboardMenu, DashboardStar } from '../browse/DashboardTitleControls';
import { MenuRow } from '../browse/RowMenu';
import { useDashboardCrumbs } from '../workspace/useDashboardCrumbs';
import { downloadDashboardYaml } from './exportYaml';
import { LockButton, LockLine } from './Lock';
import { ReportsMenuItem } from './ReportsMenuItem';
import { PublicTag } from './share/PublicTag';
import { SharePanel } from './share/SharePanel';
import { hasTabs, openTabLink } from './tabs';

// How long "copied" stays on the button, and how long the line naming the tab stays beside it.
const COPIED_MS = 2000;
const COPIED_TAB_MS = 4000;

/**
 * Copies the page address, which already carries the applied filters. On a
 * dashboard with tabs the address also names the open tab, and the line next
 * to the button says which tab the link opens.
 */
function CopyLink({ tab }: { tab: Tab | null }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    await navigator.clipboard.writeText(tab === null ? window.location.href : openTabLink(window.location.href, tab));
    setCopied(true);
    window.setTimeout(() => setCopied(false), tab === null ? COPIED_MS : COPIED_TAB_MS);
  }
  return (
    <>
      {tab !== null && (
        <span role="status" className="self-center text-label text-up empty:absolute">
          {copied ? t('tabs.link_copied').replace('{name}', tab.name) : ''}
        </span>
      )}
      <button type="button" onClick={() => void copy()} className={buttonClass()}>
        <Icon name="link" />
        {/* An icon alone on phones, so the row holds four controls; the words stay for screen readers. */}
        <span aria-live={tab === null ? 'polite' : 'off'} className="max-phone:sr-only">{copied && tab === null ? t('dashboard.link_copied') : t('dashboard.copy_link')}</span>
      </button>
    </>
  );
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
  onArrange: () => void;
}

interface ActionsProps extends HeaderProps {
  exporter: ReturnType<typeof useDashboardExport>;
  shareOpen: boolean;
  onShareOpen: (open: boolean) => void;
}

/** The title row's actions: copy, export, share, edit, refresh, and "…". */
function HeaderActions({ dashboard, admin, tab, canRefresh, applied, saved, onArrange, exporter, shareOpen, onShareOpen }: ActionsProps) {
  const queryClient = useQueryClient();
  return (
    <div role="group" aria-label={t('dashboard.actions')} className="flex flex-wrap gap-2 max-phone:gap-1.5">
      <span role="status" className="self-center text-label text-up empty:absolute">
        {saved ? t('arrange.saved') : ''}
      </span>
      <CopyLink tab={tab} />
      <ExportPanel dashboard={dashboard} openTab={tab} applied={applied} busy={exporter.state.phase === 'running'} onStart={exporter.start} />
      {admin && <SharePanel dashboard={dashboard} applied={applied} open={shareOpen} onOpenChange={onShareOpen} />}
      {dashboard.can_build && <EditAction dashboard={dashboard} tab={tab} />}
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
      {dashboard.can_build && (
        <DashboardMenu
          dashboard={dashboard}
          leading={admin ? (close) => (
            <>
              <ReportsMenuItem dashboard={dashboard} applied={applied} close={close} />
              <MenuRow close={close} item={{ label: t('dashboard.download_yaml'), icon: 'download', run: () => downloadDashboardYaml(dashboard) }} />
            </>
          ) : undefined}
          onArrange={onArrange}
        />
      )}
    </div>
  );
}

/** Where the dashboard sits, its title and description, and what can be done to all of it. */
export function DashboardHeader(props: HeaderProps) {
  const { dashboard, admin, tab, applied } = props;
  const crumbs = useDashboardCrumbs(dashboard.id);
  const exporter = useDashboardExport(dashboard, applied, tab);
  const [shareOpen, setShareOpen] = useState(false);
  return (
    <>
      <Breadcrumbs items={crumbs} />
      <div className="mt-2 flex flex-wrap items-end justify-between gap-x-5 gap-y-3">
        <div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="text-headline font-semibold text-balance">{dashboard.title}</h1>
            <DashboardStar dashboard={dashboard} />
            {admin && <PublicTag dashboardId={dashboard.id} onOpen={() => setShareOpen(true)} />}
          </div>
          {dashboard.description !== '' && (
            <p className="mt-0.5 text-control text-muted text-pretty">{dashboard.description}</p>
          )}
        </div>
        <HeaderActions {...props} exporter={exporter} shareOpen={shareOpen} onShareOpen={setShareOpen} />
      </div>
      {dashboard.lock !== null && <LockLine className="mt-3">{t('lock.dashboard')}</LockLine>}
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
    </>
  );
}
