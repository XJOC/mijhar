import type { QueryResult, VisualConfig } from '../../../api/types';
import { t } from '../../../i18n';
import { ChartProblemView } from './ChartProblemView';
import { computeKpi, isAmount, severalNumbers } from './kpi';
import { KpiCompare, KpiFigure } from './kpiParts';
import { NumberList } from './NumberList';

export function UnverifiedPeriod() {
  return <p role="alert" className="wrap-anywhere text-body text-ink-2">{t('timeView.unverified')}</p>;
}

/** The figure, then its change against the previous value when the query returns both; or several numbers by name. */
export function KpiCard({ result, visual, rows = 1 }: { result: QueryResult; visual: VisualConfig; rows?: number }) {
  if (result.period !== undefined) return <UnverifiedPeriod />;
  const numbers = severalNumbers(result, visual);
  if (numbers !== null) return <NumberList numbers={numbers} money={visual.money} rows={rows} />;
  const computed = computeKpi(result, visual.y);
  const amount = isAmount(result.columns, visual);
  if (!computed.ok) {
    return <ChartProblemView problem={computed.problem} />;
  }
  const { value, previous, change } = computed.kpi;
  return (
    // The figure follows its title, so the figures of a row share one line; what a card has left stays under them.
    <div className="flex flex-col">
      <KpiFigure cell={value} money={amount} />
      {change !== null && <KpiCompare change={change} better={visual.better ?? 'up'} previous={previous} money={amount} />}
    </div>
  );
}
