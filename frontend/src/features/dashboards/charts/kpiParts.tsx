import type { CSSProperties } from 'react';

import type { Better, Cell } from '../../../api/types';
import { Amount } from '../../../components/Riyal';
import { t } from '../../../i18n';
import { formatCell, formatFixed, formatPercent, isNumericCell } from './format';
import { changeTone } from './kpi';

// JetBrains Mono advances every figure character 0.6em; the riyal symbol and
// its space take about one and a half characters more.
const CHAR_EM = 0.6;
const SYMBOL_CHARS = 1.5;

// A figure that shares its line never shrinks below this to make room: what is beside it wraps instead.
const SHARED_MIN_PX = 22;

/**
 * The figure's own size, or smaller when its characters would pass the cell's
 * width (cqi), so a long amount shrinks instead of losing its start. A cell may
 * hold back `--figure-room` for what stands on the figure's line.
 */
function fitToCell(text: string, money: boolean): CSSProperties {
  const chars = text.length + (money ? SYMBOL_CHARS : 0);
  const em = chars * CHAR_EM;
  const width = `min(100cqi, max(100cqi - var(--figure-room, 0px), ${(em * SHARED_MIN_PX).toFixed(0)}px))`;
  return { fontSize: `min(1em, calc(${width} / ${em.toFixed(2)}))` };
}

/**
 * The line under a figure. It grows with the figure's ceiling and the cell, so beside a stage's huge number it
 * is not a footnote; on a board it stays the label size.
 */
export const COMPARE_TEXT =
  'text-label [--compare:max(var(--text-label),min(2.6cqi,calc(var(--figure-max,44px)*0.17)))] text-(length:--compare)';

/** A cell as a figure: grouped digits as sent, NULL marked, an amount with the riyal symbol. */
export function Figure({ cell, money, fit = false }: { cell: Cell; money: boolean; fit?: boolean }) {
  const text = formatCell(cell);
  const amount = money && isNumericCell(cell);
  return <span style={fit ? fitToCell(text, amount) : undefined}>{amount ? <Amount>{text}</Amount> : text}</span>;
}

/** A number a chart computed, with its column's digits after the point, as an amount when the column is. */
export function Value({ value, money, decimals }: { value: number; money: boolean; decimals: number | null }) {
  const text = formatFixed(value, decimals);
  return money ? <Amount>{text}</Amount> : <>{text}</>;
}

export function Triangle({ up }: { up: boolean }) {
  return (
    <svg width="0.65em" height="0.65em" viewBox="0 0 8 8" aria-hidden="true" focusable="false">
      <path d={up ? 'M4 1 7.5 7h-7z' : 'M4 7 .5 1h7z'} fill="currentColor" />
    </svg>
  );
}

/**
 * The KPI's big figure: mono, ink, muted when NULL. It grows with its container up to `--figure-max` (a board
 * cell's 44px unless a stage raises it); `--figure-align` centres it where it stands alone.
 */
export function KpiFigure({ cell, money, centred = false }: { cell: Cell; money: boolean; centred?: boolean }) {
  return (
    <span
      dir="ltr"
      className={`${centred ? 'self-center' : 'mt-2 [align-self:var(--figure-align,flex-start)] max-phone:mt-1'} font-mono text-[length:clamp(24px,15cqi,var(--figure-max,44px))] leading-[1.2] font-medium tracking-[-0.02em] ${cell === null ? 'text-muted' : ''}`}
    >
      <Figure cell={cell} money={money} fit />
    </span>
  );
}

const TONE_CLASS = { good: 'text-up', bad: 'text-down', flat: 'text-muted' } as const;

/**
 * A filled triangle and the signed change, coloured by whether the change is
 * good news (`better`) and named, never colour alone. The triangle always
 * points the way the number moved.
 */
export function KpiChange({ change, better = 'up' }: { change: number; better?: Better }) {
  if (change === 0) {
    return (
      <span dir="ltr" className="font-mono text-[length:1em] font-medium text-muted">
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
      className={`inline-flex items-center gap-0.75 font-mono text-[length:1em] font-medium ${TONE_CLASS[changeTone(change, better)]}`}
    >
      <Triangle up={up} />
      {formatPercent(change)}
    </span>
  );
}
