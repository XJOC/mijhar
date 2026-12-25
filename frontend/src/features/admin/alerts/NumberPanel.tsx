import type { ReactNode } from 'react';

import { Icon } from '../../../components/icons';
import { plural, t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { limitWords, shownNumber } from '../../mail/alertText';
import { conditionHolds } from '../../mail/trackGeometry';
import { LimitTrack, trackSentence } from '../../mail/LimitTrack';
import { distanceWords } from './alertView';

interface NumberPanelProps {
  /** The number, or the count of rows for "rows appear"; null when there is none. */
  value: string | null;
  op: 'gt' | 'lt' | 'rows';
  limit: string | null;
  /** The last check failed: there is no number to trust, and a track from an old one would look live. */
  failed?: boolean;
  /** What stands under the number besides the distance: when it was checked, or when a message would go. */
  note: ReactNode;
  /** What a manual check just found, under a seam. */
  result?: string | null;
  /** The panel sits on the ground colour in the inspector and on the panel colour in the editor, whose own card is frame enough on a phone. */
  surface?: 'panel' | 'bg';
}

function Figure({ value, op, failed }: { value: string | null; op: NumberPanelProps['op']; failed: boolean }) {
  const none = value === null || failed;
  return (
    <span dir="ltr" className={`min-w-0 font-mono text-figure-kpi font-medium wrap-anywhere ${none ? 'text-muted' : ''}`}>
      {none ? t('alert.no_number') : op === 'rows' ? plural('alert.ev.rows', Number(value), shownNumber(value)) : shownNumber(value)}
    </span>
  );
}

/**
 * A number held against its limit: the value at 26px, the limit at the other end, the limit track at 10px, and a
 * line that says the distance in words with the amber glyph while the condition holds (The Limit Track Rule).
 * The inspector and the editor's "الرقم الآن" draw it the same way.
 */
export function NumberPanel({ value, op, limit, failed = false, note, result = null, surface = 'bg' }: NumberPanelProps) {
  const direction = op === 'gt' ? 'gt' : 'lt';
  const numeric = value !== null && !failed && op !== 'rows' && limit !== null && Number.isFinite(Number(value)) && Number.isFinite(Number(limit));
  const distance = distanceWords({ op, limit, last_value: value });
  return (
    <section aria-label={t('alert.number_panel')} className={`rounded-md border border-seam px-3.5 pt-3 pb-3.5 ${surface === 'bg' ? 'bg-bg' : 'bg-panel max-phone:border-0 max-phone:p-0'}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-2.5">
        <Figure value={value} op={op} failed={failed} />
        <span className="text-label text-muted">{op === 'rows' || limit === null ? t('alert.limit_none') : fill(t('alert.limit_of'), { limit: limitWords({ op, limit }) })}</span>
      </div>
      {numeric && limit !== null && (
        <div className="mt-2.5">
          <LimitTrack
            large
            surface={surface}
            value={Number(value)}
            limit={Number(limit)}
            op={direction}
            label={trackSentence(shownNumber(value), shownNumber(limit), direction, conditionHolds(Number(value), Number(limit), direction))}
          />
        </div>
      )}
      <p className="mt-2.5 flex flex-wrap items-center gap-x-1.5 text-label text-ink-2 text-pretty">
        {distance !== null && !failed && (
          <span className={`flex items-center gap-1 ${distance.holds ? 'font-medium text-warn' : ''}`}>
            {distance.holds && <Icon name="warn" size={14} />}
            {distance.text}
          </span>
        )}
        <span className="text-muted">{note}</span>
      </p>
      {result !== null && <p className="mt-2 border-t border-seam pt-2 text-label text-ink-2 text-pretty">{result}</p>}
    </section>
  );
}
