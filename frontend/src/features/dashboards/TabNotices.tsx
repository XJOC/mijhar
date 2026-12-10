import { Link } from 'react-router';

import type { Tab } from '../../api/types';
import { buttonClass, IconButton } from '../../components/Button';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';

/** Said once under the strip when the address names a tab the dashboard no longer has. */
export function MissingTabNotice({ onClose }: { onClose: () => void }) {
  return (
    <div
      role="status"
      className="mt-3 flex items-center gap-2.5 rounded-md border border-seam-strong bg-panel py-2 ps-3 pe-2.5 text-control text-ink-2"
    >
      <Icon name="info" className="text-accent-text" />
      <span className="flex-1">{t('tabs.missing_notice')}</span>
      <IconButton label={t('tabs.dismiss')} onClick={onClose}>
        <Icon name="close" />
      </IconButton>
    </div>
  );
}

/** A tab with no cards: what that means and, for whoever may add one, the way to the first. */
export function EmptyTab({ dashboardId, tab, admin, editable }: { dashboardId: number; tab: Tab; admin: boolean; editable: boolean }) {
  const builder = editable ? t('build.empty_tab') : t('tabs.empty_viewer');
  return (
    <div className="flex min-h-72.5 flex-col items-start justify-center gap-3 rounded-md border border-seam bg-panel px-7 py-6">
      <h2 className="text-title font-semibold">{t('tabs.empty_title')}</h2>
      <p className="max-w-[56ch] text-control text-ink-2">{admin ? t('tabs.empty_admin') : builder}</p>
      {editable && (
        <Link to={`/dashboards/${String(dashboardId)}/edit?tab=${String(tab.id)}`} className={`${buttonClass()} no-underline`}>
          <Icon name="plus" size={15} />
          {t('tabs.add_to').replace('{name}', tab.name)}
        </Link>
      )}
    </div>
  );
}
