import type { Better, QueryResult } from '../../../api/types';
import { t } from '../../../i18n';
import { ChartProblemView } from './ChartProblemView';
import { computeKpi } from './kpi';
import { Figure, KpiChange, KpiFigure } from './kpiParts';

interface KpiCardProps {
  result: QueryResult;
  /** `visual_config.money`: the value and its previous are one measure, so either column makes both amounts. */
  money: readonly string[];
  /** Which way is good news, for the colour of the change; "up" when the card sets none. */
  better?: Better;
}

export function UnverifiedPeriod() {
  return <p role="alert" className="wrap-anywhere text-body text-ink-2">{t('timeView.unverified')}</p>;
}

/** The figure, then its change against the previous value when the query returns both. */
export function KpiCard({ result, money, better = 'up' }: KpiCardProps) {
  if (result.period !== undefined) return <UnverifiedPeriod />;
  const computed = computeKpi(result);
  const amount = result.columns.some((column) => money.includes(column));
  if (!computed.ok) {
    return <ChartProblemView problem={computed.problem} />;
  }
  const { value, previous, change } = computed.kpi;
  return (
    <div className="flex flex-col">
      <KpiFigure cell={value} money={amount} />
      {change !== null && (
        <p className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-label text-muted">
          <KpiChange change={change} better={better} />
          <span>
            {t('kpi.versus')} <span dir="ltr" className="font-mono text-figure">
              <Figure cell={previous} money={amount} />
            </span>
          </span>
        </p>
      )}
    </div>
  );
}
