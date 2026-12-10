import { plural, t } from '../../../i18n';
import { formatNumber } from '../charts/format';
import { usePublicLinks } from '../../public/linkQueries';
import { ShareIcon } from '../../public/shareIcons';

/**
 * Beside an admin's title when the dashboard has at least one public link:
 * "رابط عام واحد", "رابطان عامان". It opens the share panel; viewers never see it.
 */
export function PublicTag({ dashboardId, onOpen }: { dashboardId: number; onOpen: () => void }) {
  const count = usePublicLinks(dashboardId).data?.length ?? 0;
  if (count === 0) {
    return null;
  }
  return (
    <button
      type="button"
      aria-label={t('share.tag_label')}
      onClick={onOpen}
      className="inline-flex h-5.5 items-center gap-1.5 rounded-sm border border-seam-strong px-2 text-label-small text-ink-2 transition-colors duration-150 ease-standard hover:bg-panel-2 hover:text-ink"
    >
      <ShareIcon name="globe" size={14} />
      {plural('share.links', count, formatNumber(count))}
    </button>
  );
}
