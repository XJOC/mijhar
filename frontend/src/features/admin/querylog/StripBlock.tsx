import type { RunTick } from '../../../api/queryLog';
import { t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { withWhen } from '../../mail/alertTime';
import { stamp, when } from './logTime';
import { shortSeconds } from './logWords';
import { Figures } from './marks';
import { RunStrip } from './RunStrip';
import { editColumn } from './stripGeometry';

interface StripBlockProps {
  heading: string;
  strip: readonly RunTick[];
  limit: number;
  now: Date;
  /** When the card was last edited; drawn and named only when it falls within the strip. */
  editedAt: string | null;
  ringed?: number;
  onPick: (runId: number) => void;
}

function Key({ mark, text }: { mark: string; text: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden="true" className={mark} />
      <span>
        <Figures text={text} small />
      </span>
    </span>
  );
}

const BAR = 'h-2.5 w-2 rounded-hair';

function Legend({ limit, edit }: { limit: number; edit: string | null }) {
  return (
    <div className="flex flex-wrap gap-x-3.5 gap-y-1 text-label-small text-ink-2">
      <Key mark={`${BAR} bg-prev`} text={t('querylog.legend.ok')} />
      <Key mark={`${BAR} bg-down`} text={t('querylog.legend.failed')} />
      <Key mark={`${BAR} bg-warn`} text={t('querylog.legend.cut')} />
      <Key mark="w-3.5 border-t border-dashed border-muted" text={fill(t('querylog.legend.half'), { time: shortSeconds(limit / 2) })} />
      {edit !== null && <Key mark="h-3 w-0.5 bg-ink-2" text={edit} />}
      <span>{t('querylog.legend.height')}</span>
    </div>
  );
}

/** The strip at full width inside its seam frame, with the times of its ends and what its marks mean. */
export function StripBlock({ heading, strip, limit, now, editedAt, ringed, onPick }: StripBlockProps) {
  const edited = editColumn(strip, editedAt) === null ? null : editedAt;
  const first = strip[0];
  const last = strip.at(-1);
  return (
    <section className="grid gap-2">
      <h3 className="text-label font-medium text-muted">
        <Figures text={heading} small />
      </h3>
      <div className="rounded-md border border-seam bg-bg px-2 pt-2 pb-1.5">
        <RunStrip strip={strip} limit={limit} size="large" now={now} editedAt={edited} onPick={onPick} {...(ringed === undefined ? {} : { ringed })} />
        {first !== undefined && last !== undefined && (
          <div dir="ltr" className="mt-1 flex justify-between gap-2 text-label-small text-muted">
            <span dir="auto">
              <Figures text={stamp(first[1], now)} small />
            </span>
            <span dir="auto">
              <Figures text={stamp(last[1], now)} small />
            </span>
          </div>
        )}
      </div>
      <Legend limit={limit} edit={edited === null ? null : withWhen(t('querylog.legend.edit'), when(edited, now))} />
    </section>
  );
}
