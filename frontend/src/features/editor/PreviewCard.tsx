import { useId } from 'react';

import type { Layout } from '../../api/types';
import { t } from '../../i18n';
import { hasPeriod } from '../dashboards/AnalyticCard';
import { drawsBarList } from '../dashboards/charts/barLayout';
import { cellFrame, cellRoom, rowSpanClass, spanClass } from '../dashboards/grid';
import { headerPeriod } from '../dashboards/headerPeriod';
import { formatRunTime } from '../dashboards/runTime';
import { CardHeader } from '../dashboards/WidgetHeader';
import { useSubjectText } from '../questions/words';
import { PreviewBody, type PreviewBodyProps } from './PreviewBody';

interface PreviewCardProps extends Omit<PreviewBodyProps, 'stage' | 'onDropCondition'> {
  layout: Layout;
  /** The card stands on the brand's colour. */
  lead: boolean;
  /** The question changed after this result, and the body dims. */
  stale: boolean;
  /** The next result comes only when it is asked for, so the stamp warns too. */
  waits?: boolean;
  /** The preview shows the first 100 rows of a question with no summary, and the stamp says so. */
  capped?: boolean;
}

/** "معاينة 09:14:03": when the shown result arrived, and in warn when the SQL moved on since. */
function Stamp({ at, stale, capped }: { at: number; stale: boolean; capped: boolean }) {
  return (
    <span className={`flex flex-wrap gap-x-3 text-label whitespace-nowrap ${stale ? 'text-warn' : 'text-muted'}`}>
      <span>
        {t('editor.stamp')}{' '}
        <time dateTime={new Date(at).toISOString()} dir="ltr" className="font-figure text-figure-small">
          {formatRunTime(at)}
        </time>
      </span>
      {capped && <span>{t('builder.first_rows')}</span>}
      {stale && <span>{t('editor.before_edit')}</span>}
    </span>
  );
}

/**
 * The card as the board draws it, from the board's own parts, with the
 * preview's result in place of the card's run (DESIGN.md, Card editor: Preview).
 */
export function PreviewCard({ layout, lead, stale, waits = false, capped = false, ...body }: PreviewCardProps) {
  const headingId = useId();
  const words = useSubjectText();
  const { form, preview, builder } = body;
  const compared = hasPeriod(form, preview.result);
  const unverifiable = compared && (stale || !form.visual_config.period || !preview.result?.period ||
    form.chart_type !== 'kpi' || form.visual_config.kpi_mode !== 'series');
  const result = preview.pending || preview.error !== null || unverifiable || (builder && builder !== 'ready') ? null : preview.result;
  const compact = form.chart_type === 'kpi' || drawsBarList(form.chart_type, form.visual_config, result ?? undefined);
  const shownAt = result === null || (compared && result !== preview.lastGood?.result) ? null : (preview.lastGood?.at ?? null);
  const bleed = form.chart_type === 'table' && result !== null && result.rows.length > 0;
  return (
    <section
      aria-labelledby={headingId}
      data-lead={lead ? '' : undefined}
      className={`group @container relative flex min-h-0 min-w-0 flex-col overflow-hidden ${lead ? 'bg-field' : 'bg-panel'} ${cellRoom(layout)} ${cellFrame(layout)} ${spanClass(form.width, form.chart_type, form.visual_config)} ${rowSpanClass(form.height)}`}
    >
      <CardHeader
        title={form.title.trim() === '' ? words('widgets.new_title') : form.title}
        headingId={headingId}
        truncated={result?.truncated === true}
        compact={compact}
        period={compared ? null : headerPeriod(form.chart_type, form.visual_config, result ?? undefined)}
        lead={lead}
        // Over SQL its run stands above and says when; the builder's preview runs by itself, so its card does.
        stamp={shownAt === null || builder === undefined ? null : <Stamp at={shownAt} stale={stale && waits} capped={capped} />}
        // A preview's card does nothing, and tools that take the title's room would only push it to two lines.
        tools={[]}
        inert
      />
      <div className={`flex min-h-0 flex-1 flex-col -mx-(--cell-x) -mb-(--cell-b) ${lead ? 'on-field' : ''} ${bleed ? 'mt-2.5' : 'overflow-auto px-(--cell-x) pt-1 pb-(--cell-b)'} transition-opacity duration-200 ${stale && result !== null ? 'opacity-50' : ''}`}>
        <PreviewBody {...body} preview={{ ...preview, result }} />
      </div>
    </section>
  );
}
