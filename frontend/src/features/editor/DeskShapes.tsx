import { useState } from 'react';

import type { BuilderDef } from '../../api/builder';
import type { ChartType, QueryResult, VisualConfig } from '../../api/types';
import { ChartTypeIcon } from '../../components/ChartTypeIcon';
import { t } from '../../i18n';
import type { VisualReason } from '../builder/suggestVisual';
import { isKpiLike } from '../dashboards/cardKind';
import { drawingFace } from '../dashboards/drawingFace';
import { CHOICE } from '../dashboards/FormSwitch';
import { makesTotal, sharesScale } from './matrixSuggestion';
import { fittingTypes, rareType } from './rareAxes';
import { applySuggestion } from './useBuilderCard';
import type { CardDraft } from './useCardDraft';
import { withType, type WidgetForm } from './widgetInput';

// The shapes each form of question reads well as. The table is always among them: it is how the rows are seen.
const SHAPES_FOR: Record<VisualReason, readonly ChartType[]> = {
  date_breakdown: ['line', 'bar', 'table'],
  category_breakdown: ['bar', 'pie', 'table'],
  single_measure: ['kpi', 'table'],
  two_breakdowns: ['pivot', 'table'],
  several_measures: ['kpi', 'table'],
  several_by_date: ['table', 'line', 'bar'],
  several_by_category: ['table', 'bar'],
  no_summary: ['table', 'bar'],
};

interface Fit {
  /** The drawings the question has just had. */
  left?: readonly ChartType[];
  /** Its values are parts of a whole, which is what a pie shows. */
  parts?: boolean;
  /** Its several values can stand on one axis. */
  scaled?: boolean;
}

/**
 * The few shapes worth a button: what the question's form calls for, the rare ones only when the result fits them, and
 * always the ones it has or has just had. One drawing alone needs no button.
 */
export function deskShapes(reason: VisualReason, current: ChartType, result: QueryResult | null, { left = [], parts = true, scaled = false }: Fit = {}): ChartType[] {
  if ((reason === 'no_summary' && current === 'table') || (reason === 'single_measure' && isKpiLike(current))) return [];
  const rare: readonly ChartType[] = fittingTypes(result);
  const several = reason === 'several_by_date' || reason === 'several_by_category';
  const fits = (type: ChartType) => {
    if (type === current || type === 'table') return true;
    if (type === 'pie') return parts;
    return several ? scaled : !rareType(type) || rare.includes(type);
  };
  const shapes = [...new Set([...SHAPES_FOR[reason].filter(fits), ...left, current])];
  return shapes.length < 2 ? [] : shapes;
}

/** Coming back to a drawing: as it was left, with the names and the amounts as they are now. */
function restored(form: WidgetForm, type: ChartType, kept: VisualConfig): WidgetForm {
  const { money, table_columns: columns } = form.visual_config;
  return { ...form, chart_type: type, visual_config: { ...kept, money, ...(columns === undefined ? {} : { table_columns: columns }) } };
}

/**
 * How each drawing was set when it was left, so a look at the rows and back loses nothing. Another question starts
 * over: its columns are others.
 */
function useLeftDrawings(def: BuilderDef | null) {
  const [left, setLeft] = useState<{ def: BuilderDef | null; drawings: Partial<Record<ChartType, VisualConfig>> }>({ def, drawings: {} });
  const drawings = left.def === def ? left.drawings : {};
  return {
    drawings,
    leave: ({ chart_type: type, visual_config: visual }: WidgetForm) => setLeft({ def, drawings: { ...drawings, [type]: visual } }),
  };
}

/** How the answer is drawn, in words beside their icons, the chosen one filled. */
export function DeskShapes({ draft }: { draft: CardDraft }) {
  const { builder, form } = draft;
  const { drawings, leave } = useLeftDrawings(builder.def);
  const { suggestion } = builder;
  if (suggestion === null) return null;
  const result = draft.preview.lastGood?.result ?? null;
  const shapes = deskShapes(suggestion.reason, form.chart_type, result, {
    left: Object.keys(drawings) as ChartType[],
    parts: makesTotal(builder.def, suggestion.y[0]),
    scaled: sharesScale(result, builder.def?.measures.map((measure) => measure.as) ?? []),
  });
  if (shapes.length === 0) return null;
  const pick = (type: ChartType) => {
    if (type === form.chart_type) return;
    const kept = drawings[type];
    leave(form);
    if (kept !== undefined) builder.onUserForm(restored(form, type, kept));
    else builder.onUserForm(type === suggestion.type ? applySuggestion(form, suggestion, draft.isNew) : withType(form, type, draft.isNew, result));
  };
  return (
    <div role="group" aria-label={t('desk.shapes')} className="flex flex-wrap items-center gap-0.5">
      {shapes.map((type) => {
        const face = drawingFace(type, form.visual_config, result ?? undefined);
        return (
          <button key={type} type="button" aria-pressed={form.chart_type === type} onClick={() => pick(type)} className={CHOICE}>
            <ChartTypeIcon type={face.icon} />
            {face.word}
          </button>
        );
      })}
    </div>
  );
}
