import type { CSSProperties } from 'react';

import { Amount } from '../../../components/Amount';
import { t } from '../../../i18n';
import { figureEm } from './figureWidth';
import { formatFixed } from './format';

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
  // A long amount shrinks to the hole's width instead of touching the ring.
  const fit: CSSProperties = { fontSize: `min(1em, calc(var(--ring-d, 0px) * 0.86 / ${figureEm(text, '', money).toFixed(2)}))` };
  return (
    <div
      className="pointer-events-none absolute inset-x-0 top-(--ring-cy,50%) flex -translate-y-1/2 flex-col items-center text-center text-figure-kpi-phone @max-[240px]:hidden in-[.answer-stage]:text-[length:clamp(1rem,4cqi,44px)]"
      data-testid="pie-total"
    >
      <span dir="ltr" className="font-figure font-bold text-ink" style={fit}>
        {money ? <Amount>{text}</Amount> : text}
      </span>
      <span className="text-label-small text-muted in-[.answer-stage]:text-[length:clamp(var(--text-label-small),0.45em,20px)]">{t('chart.pie_total')}</span>
    </div>
  );
}
