import { removeCondition } from '../builder/defOps';
import type { BuilderCardState } from './PreviewBody';
import type { CardDraft } from './useCardDraft';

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

/** "أزل آخر شرط", offered with an empty answer to whoever may change the question. */
export function dropCondition({ builder, access }: CardDraft): (() => void) | undefined {
  const def = builder.def;
  if (access === 'looks' || !def || def.conditions.length === 0) return undefined;
  return () => builder.setDef(removeCondition(def, def.conditions.length - 1));
}
