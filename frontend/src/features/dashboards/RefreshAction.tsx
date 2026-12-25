import { WAITING } from '../../components/Button';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { formatClock } from './runTime';

interface RefreshActionProps {
  /** When what is on the screen arrived; null while nothing has. */
  at: number | null;
  /** What asking again covers, for the name read aloud and on hover. */
  covers: string;
  busy?: boolean;
  onRefresh: () => void;
  className: string;
}

/** "تحديث", which carries the time of what is on the screen, so the time takes no line of its own. */
export function RefreshAction({ at, covers, busy = false, onRefresh, className }: RefreshActionProps) {
  const label = at === null ? covers : `${covers}. ${t('board.updated')} ${formatClock(at)}`;
  return (
    <button type="button" aria-label={label} title={label} aria-disabled={busy} onClick={busy ? undefined : onRefresh} className={`${className} ${WAITING}`}>
      <Icon name="refresh" className={busy ? 'animate-spin' : ''} />
      <span>
        {t('widget.refresh')}
        {at !== null && (
          <>
            {' '}
            <time dateTime={new Date(at).toISOString()} dir="ltr" className="font-figure font-normal text-muted">
              {formatClock(at)}
            </time>
          </>
        )}
      </span>
    </button>
  );
}
