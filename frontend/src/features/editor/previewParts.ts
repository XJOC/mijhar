import { removeCondition } from '../builder/defOps';
import type { BuilderCardState } from './PreviewBody';
import { validAxes } from './rareAxes';
import type { CardDraft } from './useCardDraft';
import type { WidgetForm } from './widgetInput';

/** What a builder card's question allows the preview to show; undefined for a SQL card. */
export function builderState(draft: CardDraft): BuilderCardState | undefined {
  const { builder } = draft;
  if (!builder.active) {
    return undefined;
  }
  if (builder.def?.table === '') {
    return 'no_table';
  }
  if (builder.schema.isPending) {
    return 'loading';
  }
  return builder.broken ? 'broken' : 'ready';
}

/**
 * The form as the answer in hand can be drawn. One from before the question took its second name has no pairs to cross,
 * so its rows stand there until the next one comes.
 */
export function drawable({ form, preview, sqlNewerThanRun }: CardDraft): WidgetForm {
  const old = form.chart_type === 'pivot' && sqlNewerThanRun && preview.result !== null;
  return old && !validAxes('pivot', form.visual_config, preview.result) ? { ...form, chart_type: 'table' } : form;
}

/** "أزل آخر شرط", offered with an empty answer to whoever may change the question. */
export function dropCondition({ builder, access }: CardDraft): (() => void) | undefined {
  const def = builder.def;
  if (access === 'looks' || !def || def.conditions.length === 0) return undefined;
  return () => builder.setDef(removeCondition(def, def.conditions.length - 1));
}
