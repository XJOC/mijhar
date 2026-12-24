import type { Better, QueryResult } from '../../../api/types';
import { ChartProblemView } from './ChartProblemView';
import { computeKpi } from './kpi';
import { KpiCompare, KpiFigure } from './kpiParts';

interface KpiCardProps {
  result: QueryResult;
  /** `visual_config.money`: the value and its previous are one measure, so either column makes both amounts. */
  money: readonly string[];
  /** Which way is good news, for the colour of the change; "up" when the card sets none. */
  better?: Better;
}

/** The figure, then its change against the previous value when the query returns both. */
export function KpiCard({ result, money, better = 'up' }: KpiCardProps) {
  const computed = computeKpi(result);
  const amount = result.columns.some((column) => money.includes(column));
  if (!computed.ok) {
    return <ChartProblemView problem={computed.problem} />;
  }
  const { value, previous, change } = computed.kpi;
  return (
    // On a board the figure stands at the foot of its card, so the figures of a row share one line. On phones the
    // comparison of a two-up card may wrap, so there they share the line under the title.
    <div className="mt-auto flex flex-col max-phone:mt-0 in-[.answer-stage]:mt-0">
      <KpiFigure cell={value} money={amount} />
      {change !== null && <KpiCompare change={change} better={better} previous={previous} money={amount} />}
    </div>
  );
}
