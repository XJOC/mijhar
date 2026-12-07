import type { ReactNode } from 'react';

import { Amount } from '../../../components/Riyal';
import { t } from '../../../i18n';
import type { ChartData } from './chartData';
import { formatFixed } from './format';

// The longest bar leaves room at its end for the value (DESIGN.md, Bar list).
const LONGEST_BAR = 76;

function Figure({ value, money, decimals }: { value: number; money: boolean; decimals: number | null }) {
  const text = formatFixed(value, decimals);
  return money ? <Amount>{text}</Amount> : <>{text}</>;
}

interface BarListProps {
  data: ChartData;
  /** When the result arrived, at the footer's end beside the total (DESIGN.md, Bar list). */
  stamp?: ReactNode;
}

/** One bar per row: label, accent bar, value in mono at its end, and the total below. */
export function BarList({ data, stamp }: BarListProps) {
  const values = data.series[0]?.values ?? [];
  const money = data.series[0]?.money === true;
  const decimals = data.series[0]?.decimals ?? null;
  const largest = Math.max(0, ...values.map((value) => value ?? 0));
  const total = values.reduce<number>((sum, value) => sum + (value ?? 0), 0);
  // The rows scroll and the footer stays: in a short cell the total and its time remain in view.
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ul className="grid min-h-0 grid-cols-[minmax(56px,max-content)_minmax(0,1fr)] items-center gap-x-2.5 gap-y-2.75 overflow-y-auto pt-1 text-control">
        {data.labels.map((label, index) => {
          const value = values[index] ?? null;
          const width = value === null || largest === 0 ? 0 : (Math.max(value, 0) / largest) * LONGEST_BAR;
          return (
            <li key={`${String(index)}-${label}`} className="contents">
              <span className="max-w-40 truncate" title={label}>
                {label}
              </span>
              <span className="flex min-w-0 items-center gap-2">
                <span
                  aria-hidden="true"
                  className="h-4 min-w-0 rounded-e-[3px] bg-accent"
                  style={{ width: `${width.toFixed(1)}%` }}
                />
                <span dir="ltr" className="font-mono text-figure whitespace-nowrap text-ink-2">
                  {value === null ? t('value.null') : <Figure value={value} money={money} decimals={decimals} />}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
      <div className="mt-3.5 flex shrink-0 flex-wrap items-baseline justify-between gap-x-3 border-t border-seam pt-2.5 text-label text-muted">
        <p>
          {t('chart.total')} <span dir="ltr" className="font-mono text-figure">
            <Figure value={total} money={money} decimals={decimals} />
          </span>
        </p>
        {stamp}
      </div>
    </div>
  );
}
