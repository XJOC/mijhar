import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';

import type { DashboardView } from '../../api/types';
import { Breadcrumbs } from '../../components/Breadcrumbs';
import { buttonClass, IconButton } from '../../components/Button';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { useDashboardCrumbs } from '../workspace/useDashboardCrumbs';

// How long "copied" stays on the button.
const COPIED_MS = 2000;

function CopyLink() {
  const [copied, setCopied] = useState(false);
  async function copy() {
    // The URL already carries the applied filters, so the link reproduces this view.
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

/** Where the dashboard sits, its title and description, and what can be done to all of it. */
export function DashboardHeader({ dashboard, canEdit }: { dashboard: DashboardView; canEdit: boolean }) {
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
          <CopyLink />
          {canEdit && (
            <Link to={`/admin/dashboards/${String(dashboard.id)}`} className={`${buttonClass()} no-underline max-phone:hidden`}>
              <Icon name="edit" />
              {t('dashboard.edit')}
            </Link>
          )}
          <IconButton
            label={t('dashboard.refresh_all')}
            onClick={() => void queryClient.invalidateQueries({ queryKey: ['widgets'] })}
          >
            <Icon name="refresh" />
          </IconButton>
        </div>
      </div>
    </>
  );
}
