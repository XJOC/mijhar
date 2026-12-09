import type { Alert } from '../../../api/types';
import { Icon } from '../../../components/icons';
import { plural, t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { agoLabel } from '../../mail/alertTime';
import { limitWords, shownNumber } from '../../mail/alertText';
import { conditionHolds } from '../../mail/trackGeometry';
import { LimitTrack, trackSentence } from '../../mail/LimitTrack';
import { distanceWords } from './alertView';

interface NumberPanelProps {
  alert: Alert;
  now: Date;
  /** What a manual check just found, said in a line under the track. */
  result?: string | null;
}

/**
 * The selected alert's number: the value at 26px, the limit at the other end, the limit track at 10px, and one
 * line that says the distance in words with the amber glyph while the condition holds. A failed check has no
 * number, and a track drawn from an old value would look live, so it draws none (The Failed-Check-Is-Loud Rule).
 */
export function NumberPanel({ alert, now, result = null }: NumberPanelProps) {
  const value = alert.last_value;
  const failed = alert.state === 'failed' && !alert.paused;
  const numeric = value !== null && !failed && alert.op !== 'rows' && alert.limit !== null && Number.isFinite(Number(value)) && Number.isFinite(Number(alert.limit));
  const distance = distanceWords(alert);
  return (
    <section aria-label={t('alert.number_panel')} className="mx-4 rounded-md border border-seam bg-bg px-3.5 pt-3 pb-3.5">
      <div className="flex items-baseline justify-between gap-2.5">
        <span dir="ltr" className={`font-mono text-figure-kpi font-medium ${value === null || failed ? 'text-muted' : ''}`}>
          {value === null || failed ? t('alert.no_number') : alert.op === 'rows' ? plural('alert.ev.rows', Number(value), shownNumber(value)) : shownNumber(value)}
        </span>
        <span className="text-label text-muted">{alert.op === 'rows' ? t('alert.limit_none') : fill(t('alert.limit_of'), { limit: limitWords(alert) })}</span>
      </div>
      {numeric && (
        <div className="mt-2.5">
          <LimitTrack
            large
            surface="bg"
            value={Number(value)}
            limit={Number(alert.limit)}
            op={alert.op === 'gt' ? 'gt' : 'lt'}
            label={trackSentence(shownNumber(value), shownNumber(alert.limit ?? ''), alert.op === 'gt' ? 'gt' : 'lt', conditionHolds(Number(value), Number(alert.limit), alert.op === 'gt' ? 'gt' : 'lt'))}
          />
        </div>
      )}
      <p className="mt-2.5 flex flex-wrap items-center gap-x-1.5 text-label text-ink-2 text-pretty">
        {distance !== null && !failed && (
          <span className={`flex items-center gap-1 ${distance.holds ? 'font-medium text-warn' : ''}`}>
            {distance.holds && <Icon name="warn" size={13} />}
            {distance.text}
          </span>
        )}
        <span className="text-muted">{alert.last_checked_at === null ? t('alert.never_checked') : fill(t('alert.checked_ago'), { ago: agoLabel(alert.last_checked_at, now) })}</span>
      </p>
      {result !== null && <p className="mt-2 border-t border-seam pt-2 text-label text-ink-2 text-pretty">{result}</p>}
    </section>
  );
}
