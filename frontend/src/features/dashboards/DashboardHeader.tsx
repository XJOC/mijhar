import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';

import type { DashboardView, FilterValues, Tab } from '../../api/types';
import { Breadcrumbs } from '../../components/Breadcrumbs';
import { Icon } from '../../components/icons';
import { useIsPhone } from '../../components/useIsPhone';
import { t } from '../../i18n';
import { ExportPanel } from '../export/ExportPanel';
import { ReceiptStrip } from '../export/ReceiptStrip';
import { filtersSummary } from '../export/summary';
import { useDashboardExport } from '../export/useDashboardExport';
import { DashboardMenu, DashboardStar } from '../browse/DashboardTitleControls';
import { MenuRow } from '../browse/RowMenu';
import { newCardAddress } from '../create/newChoices';
import { useShell } from '../workspace/shell';
import { useDashboardCrumbs } from '../workspace/useDashboardCrumbs';
import { ActionWords } from './ActionWords';
import { useAutoRefresh, withoutRefresh } from './autoRefresh';
import { isPrivateCard } from './AnalyticCard';
import { isQueryCard } from './cardKind';
import type { ArrangeTarget } from './arrange/useArrangeEntry';
import { BoardRefresh } from './BoardRefresh';
import { LEADING_ACTION, MORE_ACTION, NAME_ROOM, NAMED_ACTION, NAMED_ACTIONS } from './cardTools';
import { DisplayMenu, useRefreshChoice } from './DisplayMenu';
import { downloadDashboardYaml } from './exportYaml';
import { useFullBoard } from './fullBoard';
import { FullBoardLine } from './FullBoardLine';
import { LockButton, LockLine } from './Lock';
import { ReportsMenuItem } from './ReportsMenuItem';
import { PublicTag } from './share/PublicTag';
import { SharePanel } from './share/SharePanel';
import { hasTabs, openTabLink } from './tabs';

// The current address already includes the applied filters.
function useCopyLink(tab: Tab | null, filters: DashboardView['filters']) {
  const [notice, setNotice] = useState<{ text: string; failed: boolean } | null>(null);
  useEffect(() => {
    if (notice === null) return;
    const timeout = window.setTimeout(() => setNotice(null), 4000);
    return () => window.clearTimeout(timeout);
  }, [notice]);
  async function copy() {
    try {
      const url = withoutRefresh(window.location.href, filters);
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

/** "تعديل اللوحة" and "أضف بطاقة", or the lock on a dashboard that holds a builder: a phone says it under the name alone. */
function EditActions({ dashboard, tab }: { dashboard: DashboardView; tab: Tab | null }) {
  const location = useLocation();
  if (dashboard.lock !== null) {
    return (
      <LockButton reason={t('lock.dashboard')} className={`${NAMED_ACTION} text-muted max-phone:hidden`}>
        {t('board.edit')}
      </LockButton>
    );
  }
  return (
    <>
      <Link to={`/dashboards/${String(dashboard.id)}/edit${tab === null ? '' : `?tab=${String(tab.id)}`}`} aria-label={t('board.edit')} className={LEADING_ACTION}>
        <Icon name="build" />
        <ActionWords full={t('board.edit')} short={t('action.edit')} />
      </Link>
      <Link to={newCardAddress(dashboard.id, location)} aria-label={t('widgets.add')} className={NAMED_ACTION}>
        <Icon name="plus" />
        <ActionWords full={t('widgets.add')} short={t('board.short_card')} />
      </Link>
    </>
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
  /** The cards on show that run a query: there is something to refresh, and a time to tell. */
  running: readonly number[];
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

/** What is used monthly or less, behind "…"; on a phone arranging too, which has no room in the row there. */
function MoreMenu({ dashboard, admin, applied, onArrange, copy, privateBoard, phone }: ActionsProps & { copy: ReturnType<typeof useCopyLink>; phone: boolean }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const matchLayouts = () => void navigate(`/settings/metabase-layouts?dashboard=${String(dashboard.id)}`);
  const canReport = !privateBoard && dashboard.widgets.some(widget => isQueryCard(widget) && !widget.visual_config.pivot_levels);
  return (
    <div className={MORE_ACTION}>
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
        onArrange={phone ? () => onArrange('map') : undefined}
      />
    </div>
  );
}

// A phone's one line holds six actions, and the narrowest phones five: more of them take a second line rather than
// shrink below a finger. The row's own one-line rule is the more specific, hence the marks.
const TWO_ROWS =
  'max-phone:has-[>:nth-child(7)]:grid-flow-row! max-phone:has-[>:nth-child(7)]:grid-cols-4 max-[360px]:has-[>:nth-child(6)]:grid-flow-row! max-[360px]:has-[>:nth-child(6)]:grid-cols-4';

/** Keep actions on the current board ahead of export and public sharing. */
function HeaderActions(props: ActionsProps) {
  const { dashboard, admin, tab, running, applied, saved, onArrange, exporter, shareOpen, onShareOpen, privateBoard } = props;
  const copy = useCopyLink(tab, dashboard.filters);
  const phone = useIsPhone();
  return (
    <div data-many={dashboard.can_build ? '' : undefined} className="flex flex-wrap items-center justify-end gap-x-2 stacked:w-full">
      <span role="status" className="self-center text-label text-up empty:absolute">
        {saved ? t('arrange.saved') : ''}
      </span>
      {copy.notice}
      <div role="group" aria-label={t('dashboard.actions')} className={`${NAMED_ACTIONS} ${TWO_ROWS}`}>
        {dashboard.can_build && <EditActions dashboard={dashboard} tab={tab} />}
        {dashboard.can_build && dashboard.lock === null && !phone && (
          <button type="button" aria-label={t('arrange.menu')} title={t('arrange.menu')} onClick={() => onArrange('board')} className={NAMED_ACTION}>
            <Icon name="grid" />
            {t('board.arrange')}
          </button>
        )}
        {!dashboard.can_build && (
          <button type="button" title={copy.item.label} onClick={copy.item.run} className={NAMED_ACTION}>
            <Icon name="link" />
            {t('board.copy_link')}
          </button>
        )}
        {!privateBoard && <ExportPanel dashboard={dashboard} openTab={tab} applied={applied} busy={exporter.state.phase === 'running'} onStart={exporter.start} triggerClassName={NAMED_ACTION} />}
        {admin && !privateBoard && <SharePanel dashboard={dashboard} applied={applied} open={shareOpen} onOpenChange={onShareOpen} triggerClassName={NAMED_ACTION} />}
        {running.length > 0 && <BoardRefresh widgets={running} tabbed={tab !== null} />}
        <DisplayMenu filters={dashboard.filters} />
        {dashboard.can_build && <MoreMenu {...props} copy={copy} phone={phone} />}
      </div>
    </div>
  );
}

/** The folders down to a dashboard, unless the open sidebar already shows where it sits; on a phone that is in a drawer. */
export function BoardCrumbs({ dashboardId }: { dashboardId: number }) {
  const { columnShown } = useShell();
  const crumbs = useDashboardCrumbs(dashboardId);
  return (
    <div className={`mb-2 ${columnShown ? 'hidden max-phone:block' : ''}`}>
      <Breadcrumbs items={crumbs} />
    </div>
  );
}

export function BoardDescription({ dashboard }: { dashboard: DashboardView }) {
  // As wide as what is beside it: a long description does not push the actions off the name's line.
  return dashboard.description === '' ? null : <p className="mt-1 w-0 min-w-full text-label text-pretty text-muted">{dashboard.description}</p>;
}

/** Where the dashboard sits, its title and description, and what can be done to all of it. */
export function DashboardHeader(props: HeaderProps) {
  const privateBoard = props.dashboard.widgets.some(isPrivateCard);
  // Changing eligibility unmounts any open share panel and cancels the previous export and its retry.
  return <BoardHeader key={privateBoard ? 'private' : 'regular'} {...props} privateBoard={privateBoard} />;
}

function BoardTitle({ dashboard, admin, privateBoard, full, onShare }: { dashboard: DashboardView; admin: boolean; privateBoard: boolean; full: boolean; onShare: () => void }) {
  return (
    <div className={NAME_ROOM}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {/* The star follows the name's last word, also where the name takes two lines. */}
        <div className="page-title min-w-0">
          <h1 className="inline wrap-anywhere">{dashboard.title}</h1>
          {!full && (
            <span className="-my-2 ms-3 inline-block align-middle">
              <DashboardStar dashboard={dashboard} />
            </span>
          )}
        </div>
        {!full && admin && !privateBoard && <PublicTag dashboardId={dashboard.id} onOpen={onShare} />}
      </div>
      {!full && <BoardDescription dashboard={dashboard} />}
    </div>
  );
}

function BoardHeader(props: HeaderProps & { privateBoard: boolean }) {
  const { dashboard, admin, tab, applied, running, privateBoard } = props;
  const exporter = useDashboardExport(dashboard, applied, tab);
  const [shareOpen, setShareOpen] = useState(false);
  const full = useFullBoard(useLocation().pathname);
  useAutoRefresh(useRefreshChoice(dashboard.filters).minutes);
  return (
    <>
      {!full && <BoardCrumbs dashboardId={dashboard.id} />}
      <div className="flex flex-wrap items-start justify-between gap-x-5 gap-y-3">
        <BoardTitle dashboard={dashboard} admin={admin} privateBoard={privateBoard} full={full} onShare={() => setShareOpen(true)} />
        {full ? (
          <FullBoardLine filters={dashboard.filters} widgets={running} />
        ) : (
          <HeaderActions {...props} exporter={exporter} shareOpen={shareOpen} onShareOpen={setShareOpen} />
        )}
      </div>
      {!full && dashboard.lock !== null && <LockLine className="mt-3">{t('lock.dashboard')}</LockLine>}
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
