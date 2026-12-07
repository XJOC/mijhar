import type { QueryResult } from '../../../api/types';
import { t } from '../../../i18n';
import { ChartProblemView } from './ChartProblemView';
import { formatCell, formatPercent } from './format';
import { computeKpi } from './kpi';

interface KpiCardProps {
  result: QueryResult;
}

function Triangle({ up }: { up: boolean }) {
  return (
    <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true" focusable="false">
      <path d={up ? 'M4 1 7.5 7h-7z' : 'M4 7 .5 1h7z'} fill="currentColor" />
    </svg>
  );
}

/** A filled triangle and the signed change, coloured and named, never colour alone. */
function KpiChange({ change }: { change: number }) {
  if (change === 0) {
    return (
      <span dir="ltr" className="font-mono text-figure font-medium text-muted">
        {formatPercent(change)}
      </span>
    );
  }
  const up = change > 0;
  return (
    <span
      dir="ltr"
      role="img"
      aria-label={`${t(up ? 'kpi.up' : 'kpi.down')} ${formatPercent(change)}`}
      className={`inline-flex items-center gap-0.75 font-mono text-figure font-medium ${up ? 'text-up' : 'text-down'}`}
    >
      <Triangle up={up} />
      {formatPercent(change)}
    </span>
  );
}

/** The figure, then its change against the previous value when the query returns both. */
export function KpiCard({ result }: KpiCardProps) {
  const computed = computeKpi(result);
  if (!computed.ok) {
    return <ChartProblemView problem={computed.problem} />;
  }
  const { value, previous, change } = computed.kpi;
  return (
    <div className="flex flex-col">
      <span
        dir="ltr"
        // A narrow cell takes the phone size, so a long figure is not cut at its start.
        className={`mt-1 self-start font-mono text-figure-kpi font-medium @max-[240px]:text-figure-kpi-phone max-phone:text-figure-kpi-phone ${value === null ? 'text-muted' : ''}`}
      >
        {formatCell(value)}
      </span>
      {change !== null && (
        <p className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-label text-muted">
          <KpiChange change={change} />
          <span>
            {t('kpi.versus')} <span className="font-mono text-figure">{formatCell(previous)}</span>
          </span>
        </p>
      )}
    </div>
  );
}
