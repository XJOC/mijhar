import type { DashboardView, ReportRun } from '../../../api/types';
import { t } from '../../../i18n';
import { dateTimeLabel } from '../../mail/alertTime';
import { DeliveryMark } from './DeliveryMark';
import { runLine } from './reportProblem';
import { deliveryOf } from './reportStatus';

const SHOWN = 5;

interface RunHistoryProps {
  runs: readonly ReportRun[];
  view: DashboardView | undefined;
  now: Date;
  offset: string;
}

/** The last five sends, newest first: when, how it ended, and who it reached. */
export function RunHistory({ runs, view, now, offset }: RunHistoryProps) {
  return (
    <section className="flex flex-col gap-2 border-t border-seam px-4 pt-3.5" aria-label={t('report.runs')}>
      <h3 className="text-control font-semibold">{t('report.runs')}</h3>
      {runs.length === 0 ? (
        <p className="text-label text-muted">{t('report.runs_none')}</p>
      ) : (
        <ol>
          {runs.slice(0, SHOWN).map((run) => (
            <li key={run.id} className="flex flex-col gap-0.5 border-b border-grid py-2.5 last:border-b-0">
              <span className="flex items-baseline justify-between gap-2">
                <span className="text-label text-ink-2">{dateTimeLabel(run.started_at, now, offset)}</span>
                <DeliveryMark delivery={deliveryOf(run, now)} />
              </span>
              <span className="text-label text-muted text-pretty">{runLine(run, view)}</span>
            </li>
          ))}
        </ol>
      )}
      <p className="text-label-small text-muted">{t('report.runs_note')}</p>
    </section>
  );
}
