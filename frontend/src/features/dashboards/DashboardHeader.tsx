import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';

import type { DashboardView, FilterValues, Tab } from '../../api/types';
import { Breadcrumbs } from '../../components/Breadcrumbs';
import { buttonClass, IconButton } from '../../components/Button';
import { Icon } from '../../components/icons';
import { popoverItemClass } from '../../components/Popover';
import { t } from '../../i18n';
import { ExportPanel } from '../export/ExportPanel';
import { ReceiptStrip } from '../export/ReceiptStrip';
import { filtersSummary } from '../export/summary';
import { useDashboardExport } from '../export/useDashboardExport';
import { DashboardMenu, DashboardStar } from '../browse/DashboardTitleControls';
import { useDashboardCrumbs } from '../workspace/useDashboardCrumbs';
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
        <span role="status" className="self-center text-label text-up">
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

/** What only an admin does to a dashboard: share it, and edit it (not on phones). */
function AdminActions({ dashboard, applied, tab, shareOpen, onShareOpen }: { dashboard: DashboardView; applied: FilterValues; tab: Tab | null; shareOpen: boolean; onShareOpen: (open: boolean) => void }) {
  return (
    <>
      <SharePanel dashboard={dashboard} applied={applied} open={shareOpen} onOpenChange={onShareOpen} />
      <Link to={`/dashboards/${String(dashboard.id)}/edit${tab === null ? '' : `?tab=${String(tab.id)}`}`} className={`${buttonClass()} no-underline max-phone:hidden`}>
        <Icon name="edit" />
        {t('dashboard.edit')}
      </Link>
    </>
  );
}

/** "ترتيب البطاقات" in the "…" menu, with the dashboard's other monthly work. */
function ArrangeMenuItem({ onArrange, close }: { onArrange: () => void; close: () => void }) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={() => {
        close();
        onArrange();
      }}
      className={`${popoverItemClass} max-phone:h-11`}
    >
      <Icon name="grid" />
      {t('arrange.menu')}
    </button>
  );
}

interface HeaderProps {
  dashboard: DashboardView;
  canEdit: boolean;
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

/** The title row's actions: copy, export, the admin's own, refresh, and "…". */
function HeaderActions({ dashboard, canEdit, tab, canRefresh, applied, saved, onArrange, exporter, shareOpen, onShareOpen }: ActionsProps) {
  const queryClient = useQueryClient();
  return (
    <div role="group" aria-label={t('dashboard.actions')} className="flex flex-wrap gap-2">
      <span role="status" className="self-center text-label text-up">
        {saved ? t('arrange.saved') : ''}
      </span>
      <CopyLink tab={tab} />
      <ExportPanel dashboard={dashboard} openTab={tab} applied={applied} busy={exporter.state.phase === 'running'} onStart={exporter.start} />
      {canEdit && <AdminActions dashboard={dashboard} applied={applied} tab={tab} shareOpen={shareOpen} onShareOpen={onShareOpen} />}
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
      {canEdit && (
        <DashboardMenu
          dashboard={dashboard}
          leading={(close) => (
            <>
              <ReportsMenuItem dashboard={dashboard} applied={applied} close={close} />
              <ArrangeMenuItem onArrange={onArrange} close={close} />
            </>
          )}
        />
      )}
    </div>
  );
}

/** Where the dashboard sits, its title and description, and what can be done to all of it. */
export function DashboardHeader(props: HeaderProps) {
  const { dashboard, canEdit, tab, applied } = props;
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
            {canEdit && <PublicTag dashboardId={dashboard.id} onOpen={() => setShareOpen(true)} />}
          </div>
          {dashboard.description !== '' && (
            <p className="mt-0.5 text-control text-muted text-pretty">{dashboard.description}</p>
          )}
        </div>
        <HeaderActions {...props} exporter={exporter} shareOpen={shareOpen} onShareOpen={setShareOpen} />
      </div>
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
