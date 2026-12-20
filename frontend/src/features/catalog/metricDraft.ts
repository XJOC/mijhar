import type { QueryClient } from '@tanstack/react-query';

import { applyMetric, discardReview, previewMetric } from '../../api/catalog';
import type { Impact, Metric, MetricDraft, MetricFormula, ModelField } from '../../api/catalogTypes';
import type { DashboardView } from '../../api/types';
import { meaningsFor } from './modelDraft';

export type AmountField = 'gross' | 'returns' | 'discounts';

// A list entry is structurally assignable to MetricDraft, even when it carries
// the publisher-only flag. Keep it out of both the form and the signed request.
export function asDraft(input: MetricDraft): MetricDraft {
  if (!('active' in input)) return input;
  const { id, model_id, revision, name, formula } = input;
  return { id, model_id, revision, name, formula };
}

export function moneyFields(fields: ModelField[]) {
  return fields.filter(field => field.meaning === 'money' && (field.unit === 'riyal' || field.unit === 'halala') &&
    meaningsFor(field.data_type.toLowerCase()).includes('money'));
}

export function changeField(formula: MetricFormula, part: AmountField, key: string, fields: ModelField[]) {
  const next = { ...formula, [part]: key };
  if (part === 'gross') next.unit = fields.find(field => field.key === key)?.unit ?? '';
  if (part === 'discounts' && !key) delete next.discounts;
  return next;
}

export function formulaIssue(formula: MetricFormula, fields: ModelField[]) {
  const keys = [formula.gross, formula.returns];
  if (formula.discounts != null) keys.push(formula.discounts);
  if (new Set(keys).size !== keys.length) return 'repeatedField';
  const money = moneyFields(fields);
  for (const key of keys) {
    const matches = money.filter(field => field.key === key);
    if (!key || matches.length !== 1) return 'missingField';
    if (matches[0]?.unit !== formula.unit) return 'unitMismatch';
  }
  return null;
}

export function unchanged(draft: MetricDraft, metric: Metric | null) {
  return metric !== null && draft.name.trim() === metric.name &&
    draft.formula.gross === metric.formula.gross && draft.formula.returns === metric.formula.returns &&
    draft.formula.discounts === metric.formula.discounts && draft.formula.unit === metric.formula.unit;
}

export function forgetMetricResults(client: QueryClient, uses: Impact[]) {
  if (!uses.length) return;
  const ids = new Set(uses.map(use => use.widget_id));
  client.removeQueries({
    queryKey: ['widgets'],
    predicate: ({ queryKey }) => typeof queryKey[1] === 'number' && ids.has(queryKey[1]),
  });
  // A review carries widget IDs but never grants access to a dashboard by ID.
  for (const [queryKey, board] of client.getQueriesData<DashboardView>({ queryKey: ['dashboards'] })) {
    if (board?.widgets?.some(widget => ids.has(widget.id))) client.removeQueries({ queryKey, exact: true });
  }
}

// An approved reading uses the same endpoint as a proposal. Only a proposal
// keeps its receipt, tied to that exact draft and a single decision.
export async function readImpact(input: MetricDraft, proposed: boolean, signal: AbortSignal) {
  const draft = asDraft(input);
  const { review_id, uses } = await previewMetric(draft, signal);
  const discard = () => discardReview({ review_id });
  if (signal.aborted || !proposed) {
    await discard();
    return signal.aborted ? undefined : { uses, decision: null };
  }

  const release = () => {
    // A disconnected client cannot revoke the receipt. The server expires it.
    void discard().catch(() => undefined);
  };
  signal.addEventListener('abort', release, { once: true });
  let decided = false;
  function take() {
    if (decided || signal.aborted) return false;
    decided = true;
    signal.removeEventListener('abort', release);
    return true;
  }
  const decision = {
    apply: () => take() ? applyMetric({ review_id, draft }) : undefined,
    cancel: () => take() ? discard() : undefined,
  };
  return { uses, decision };
}

export type Reading = NonNullable<Awaited<ReturnType<typeof readImpact>>>;
