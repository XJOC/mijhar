import type { QueryResult } from '../../../api/types';
import { t } from '../../../i18n';
import { ChartProblemView } from './ChartProblemView';
import { formatCell, formatPercent } from './format';
import { computeKpi } from './kpi';

interface KpiCardProps {
  result: QueryResult;
}

function KpiChange({ change }: { change: number }) {
  if (change === 0) {
    return <span className="self-start text-sm text-text-muted tabular-nums">{formatPercent(change)}</span>;
  }
  const up = change > 0;
  return (
    <span className={`flex items-center gap-1 self-start text-sm tabular-nums ${up ? 'text-positive' : 'text-negative'}`}>
      <span role="img" aria-label={t(up ? 'kpi.up' : 'kpi.down')}>
        {up ? '▲' : '▼'}
      </span>
      <span dir="ltr">{formatPercent(change)}</span>
    </span>
  );
}

/** One value, and its change from the previous value when the query returns both. */
export function KpiCard({ result }: KpiCardProps) {
  const computed = computeKpi(result);
  if (!computed.ok) {
    return <ChartProblemView problem={computed.problem} />;
  }
  const { value, change } = computed.kpi;
  return (
    <div className="flex flex-col gap-1 py-2">
      <span
        dir="ltr"
        className={`self-start text-4xl font-semibold tabular-nums ${value === null ? 'text-text-muted' : ''}`}
      >
        {formatCell(value)}
      </span>
      {change !== null && <KpiChange change={change} />}
    </div>
  );
}
