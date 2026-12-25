import { Link } from 'react-router';

import type { Tab } from '../../api/types';
import { buttonClass, IconButton } from '../../components/Button';
import { EmptyBlock } from '../../components/EmptyState';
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
export function EmptyTab({ dashboardId, tab, editable }: { dashboardId: number; tab: Tab; editable: boolean }) {
  return (
    <EmptyBlock title={t('tabs.empty_title')} message={t(editable ? 'tabs.empty_admin' : 'tabs.empty_viewer')}>
      {editable && (
        <Link to={`/dashboards/${String(dashboardId)}/edit?tab=${String(tab.id)}`} className={`${buttonClass()} mt-1 no-underline`}>
          <Icon name="plus" size={16} />
          {t('tabs.add_to').replace('{name}', tab.name)}
        </Link>
      )}
    </EmptyBlock>
  );
}
