import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';

import type { DashboardView, Tab } from '../../api/types';
import { Breadcrumbs } from '../../components/Breadcrumbs';
import { buttonClass, IconButton } from '../../components/Button';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { useDashboardCrumbs } from '../workspace/useDashboardCrumbs';
import { openTabLink } from './tabs';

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
        <span aria-live={tab === null ? 'polite' : 'off'}>{copied && tab === null ? t('dashboard.link_copied') : t('dashboard.copy_link')}</span>
      </button>
    </>
  );
}

/** Where the dashboard sits, its title and description, and what can be done to all of it. */
export function DashboardHeader({
  dashboard,
  canEdit,
  tab,
  canRefresh,
}: {
  dashboard: DashboardView;
  canEdit: boolean;
  /** The open tab; null on a dashboard without tabs. */
  tab: Tab | null;
  /** The cards on show run queries, so there is something to refresh. */
  canRefresh: boolean;
}) {
  const crumbs = useDashboardCrumbs(dashboard.id);
  const queryClient = useQueryClient();
  return (
    <>
      <Breadcrumbs items={crumbs} />
      <div className="mt-2 flex flex-wrap items-end justify-between gap-x-5 gap-y-3">
        <div>
          <h1 className="text-headline font-semibold text-balance">{dashboard.title}</h1>
          {dashboard.description !== '' && (
            <p className="mt-0.5 text-control text-muted text-pretty">{dashboard.description}</p>
          )}
        </div>
        <div role="group" aria-label={t('dashboard.actions')} className="flex flex-wrap gap-2">
          <CopyLink tab={tab} />
          {canEdit && (
            <Link to={`/admin/dashboards/${String(dashboard.id)}${tab === null ? '' : `?tab=${String(tab.id)}`}`} className={`${buttonClass()} no-underline max-phone:hidden`}>
              <Icon name="edit" />
              {t('dashboard.edit')}
            </Link>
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
        </div>
      </div>
    </>
  );
}
