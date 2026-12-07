import type { CSSProperties } from 'react';

import type { Cell, QueryResult } from '../../../api/types';
import { Amount } from '../../../components/Riyal';
import { t } from '../../../i18n';
import { ChartProblemView } from './ChartProblemView';
import { formatCell, formatPercent, isNumericCell } from './format';
import { computeKpi } from './kpi';

interface KpiCardProps {
  result: QueryResult;
  /** `visual_config.money`: the value and its previous are one measure, so either column makes both amounts. */
  money: readonly string[];
}

// JetBrains Mono advances every figure character 0.6em; the riyal symbol and
// its space take about one and a half characters more.
const CHAR_EM = 0.6;
const SYMBOL_CHARS = 1.5;

/**
 * The figure's own size, or smaller when its characters would pass the cell's
 * width (cqi), so a long amount shrinks instead of losing its start.
 */
function fitToCell(text: string, money: boolean): CSSProperties {
  const chars = text.length + (money ? SYMBOL_CHARS : 0);
  return { fontSize: `min(1em, calc(100cqi / ${(chars * CHAR_EM).toFixed(2)}))` };
}

function Figure({ cell, money, fit = false }: { cell: Cell; money: boolean; fit?: boolean }) {
  const text = formatCell(cell);
  const amount = money && isNumericCell(cell);
  return <span style={fit ? fitToCell(text, amount) : undefined}>{amount ? <Amount>{text}</Amount> : text}</span>;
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
export function KpiCard({ result, money }: KpiCardProps) {
  const computed = computeKpi(result);
  const amount = result.columns.some((column) => money.includes(column));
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
        <Figure cell={value} money={amount} fit />
      </span>
      {change !== null && (
        <p className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-label text-muted">
          <KpiChange change={change} />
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
