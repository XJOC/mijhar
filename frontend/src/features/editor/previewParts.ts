import type { MessageKey } from '../../i18n';
import { removeCondition } from '../builder/defOps';
import type { BuilderCardState } from './PreviewBody';
import type { BuilderCard } from './useBuilderCard';
import type { CardDraft } from './useCardDraft';

/** Why the preview does not run by itself: the tables are big, or one of them is a view with no estimate. */
export function waitingReason({ active, verdict }: BuilderCard): MessageKey | null {
  if (!active || verdict === null || verdict.auto || verdict.reason === 'missing') return null;
  return verdict.reason === 'view' ? 'builder.wait_view' : 'builder.wait_large';
}

/** What a builder card's question allows the preview to show; undefined for a SQL card. */
export function builderState({ builder, preview, form }: CardDraft): BuilderCardState | undefined {
  if (!builder.active) {
    return undefined;
  }
  if (builder.def?.table === '') {
    return 'no_table';
  }
  // A comparison of periods runs only where it is saved; anything else that can run by itself is about to.
  const starts = preview.ranSql === null && builder.runnable && builder.verdict?.auto === true && !form.visual_config.period;
  if (builder.schema.isPending || starts) {
    return 'loading';
  }
  return builder.broken ? 'broken' : 'ready';
}

/** "أزل آخر شرط", offered with an empty answer to whoever may change the question. */
export function dropCondition({ builder, access }: CardDraft): (() => void) | undefined {
  const def = builder.def;
  if (access === 'looks' || !def || def.conditions.length === 0) return undefined;
  return () => builder.setDef(removeCondition(def, def.conditions.length - 1));
}
