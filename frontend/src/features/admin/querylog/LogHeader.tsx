import { IconButton } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { ShowColumnButton } from '../../../components/ShowColumnButton';
import { t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { clockOf } from './logTime';
import { Figures } from './marks';

export function LogHeader({ updatedAt, busy, onRefresh }: { updatedAt: number; busy: boolean; onRefresh: () => void }) {
  return (
    <div className="flex items-end justify-between gap-6 px-6 pt-4 pb-3 max-phone:items-start max-phone:gap-3 max-phone:px-3.5 max-phone:pt-3.5">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <ShowColumnButton />
          <h1 id="querylog-title" className="text-headline font-semibold text-balance">
            {t('admin.query_log')}
          </h1>
        </div>
        <p className="mt-0.5 text-control text-muted text-pretty max-phone:text-label">
          <Figures text={t('querylog.desc')} />
        </p>
      </div>
      <div className="flex items-center gap-1.5 text-label whitespace-nowrap text-muted">
        {updatedAt > 0 && (
          <span className="max-phone:hidden">
            <Figures text={fill(t('querylog.fresh'), { time: clockOf(updatedAt) })} small />
          </span>
        )}
        <IconButton label={t('querylog.refresh')} aria-busy={busy} disabled={busy} onClick={onRefresh}>
          <Icon name="refresh" className={busy ? 'animate-spin motion-reduce:animate-none' : ''} />
        </IconButton>
      </div>
    </div>
  );
}
