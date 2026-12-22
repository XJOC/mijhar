import type { CSSProperties } from 'react';

import { Amount } from '../../../components/Riyal';
import { t } from '../../../i18n';
import { formatFixed } from './format';

// The figure's face advances every character 0.6em; the riyal symbol and its
// space take about one and a half characters more (as in kpiParts).
const CHAR_EM = 0.6;
const SYMBOL_CHARS = 1.5;

interface PieTotalProps {
  total: number;
  money: boolean;
  decimals: number | null;
}

/**
 * The sum of the slices, written in the hole of the ring as HTML so it takes the
 * page's font and colours and is read by screen readers. `--ring-cy` and
 * `--ring-d` come from the chart's layout (see `ringMiddle`). A card narrower
 * than a phone-sized KPI keeps only the ring.
 */
export function PieTotal({ total, money, decimals }: PieTotalProps) {
  const text = formatFixed(total, decimals);
  const chars = text.length + (money ? SYMBOL_CHARS : 0);
  // A long amount shrinks to the hole's width instead of touching the ring.
  const fit: CSSProperties = { fontSize: `min(1em, calc(var(--ring-d, 0px) / ${(chars * CHAR_EM).toFixed(2)}))` };
  return (
    <div
      className="pointer-events-none absolute inset-x-0 top-(--ring-cy,50%) flex -translate-y-1/2 flex-col items-center text-center @max-[240px]:hidden in-[.answer-stage]:text-[length:clamp(1rem,4cqi,44px)]"
      data-testid="pie-total"
    >
      <span dir="ltr" className="font-mono text-figure-kpi-phone font-medium text-ink" style={fit}>
        {money ? <Amount>{text}</Amount> : text}
      </span>
      <span className="text-label-small text-muted in-[.answer-stage]:text-[length:clamp(var(--text-label-small),0.45em,20px)]">{t('chart.pie_total')}</span>
    </div>
  );
}
