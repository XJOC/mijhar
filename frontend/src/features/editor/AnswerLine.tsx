import type { ReactNode } from 'react';

import type { BuilderDef } from '../../api/builder';
import type { Schema } from '../../api/types';
import { t } from '../../i18n';
import { previewText } from '../builder/previewSql';
import { formatNumber } from '../dashboards/charts/format';
import { headerPeriod } from '../dashboards/headerPeriod';
import { waitingReason } from './previewParts';
import type { StandingAnswer } from './standingAnswer';
import type { CardDraft } from './useCardDraft';

/** "أول 100 صف من نحو 28,406": the total is known only where the question shows a whole table just as it is. */
function firstRows(def: BuilderDef, schema: Schema | undefined, shown: number): string {
  const whole = !def.source && def.joins.length + def.conditions.length === 0;
  const rows = whole ? schema?.tables.find((table) => table.name === def.table)?.approx_rows : undefined;
  return rows == null || rows <= shown ? t('builder.first_rows') : t('builder.first_rows_of').replace('{total}', formatNumber(rows));
}

/** What the drawing itself does not say: its period, that it is cut, or that the question has moved on since. */
export function Facts({ draft, answer }: { draft: CardDraft; answer: StandingAnswer }) {
  const { builder } = draft;
  const { form, preview, old } = answer;
  const result = preview.pending || preview.error !== null || builder.broken ? null : preview.result;
  if (result === null) return null;
  const period = headerPeriod(form.chart_type, form.visual_config, result);
  const def = builder.active ? form.builder : null;
  // The preview's cap; a table shorter than it is shown whole.
  const cut = def !== null && result.rows.length >= 100 && previewText(def).capped;
  // SQL says both beside its run.
  const running = old && builder.active && draft.preview.pending;
  const waits = old && !running && waitingReason(builder) !== null;
  return (
    <p className="flex flex-wrap items-center gap-x-4 text-label text-muted empty:hidden max-phone:order-last max-phone:w-full">
      {period !== null && <span>{period}</span>}
      {cut && <span>{firstRows(def, builder.schema.data, result.rows.length)}</span>}
      {result.truncated && <span className="text-warn">{t('widget.truncated')}</span>}
      {waits && <span className="text-warn">{t('editor.before_edit')}</span>}
      {running && <span className="animate-late">{t('editor.running')}</span>}
    </p>
  );
}

interface AnswerLineProps {
  /** How the answer can be seen: its drawings, or its drawing and its rows. */
  views: ReactNode;
  /** What is said of it, and a run where it waits for one. */
  says: ReactNode;
  /** The tools, at the end of the line; on a phone a row of columns. */
  children: ReactNode;
}

/** The one line over an answer, whatever the question is written with. */
export function AnswerLine({ views, says, children }: AnswerLineProps) {
  return (
    // Positioned, or the words kept for screen readers leave the line and widen the page.
    <div data-answer className="relative flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 px-6 py-2 max-phone:px-3.5">
      {views}
      {says}
      <div className="ms-auto flex items-center gap-0.5 max-phone:ms-0 max-phone:grid max-phone:w-full max-phone:auto-cols-fr max-phone:grid-flow-col">{children}</div>
    </div>
  );
}
