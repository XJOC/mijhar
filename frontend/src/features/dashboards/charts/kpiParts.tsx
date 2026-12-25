import type { Better, Cell } from '../../../api/types';
import { Amount } from '../../../components/Amount';
import { t } from '../../../i18n';
import { formatFigure } from './figure';
import { figureEm, splitFraction } from './figureWidth';
import { formatCell, formatChange, formatFixed, formatPercent, isNumericCell } from './format';
import { changeTone } from './kpi';

// A figure that shares its line never shrinks below this to make room: what is beside it wraps instead.
const SHARED_MIN_PX = 22;

/**
 * The figure's own size, or smaller when its characters would pass the cell's
 * width (cqi), so a long amount shrinks instead of losing its start. A cell may
 * hold back `--figure-room` for what stands on the figure's line.
 */
export function fitToCell(em: number): string {
  const width = `min(100cqi, max(100cqi - var(--figure-room, 0px), ${(em * SHARED_MIN_PX).toFixed(0)}px))`;
  return `min(1em, calc(${width} / ${em.toFixed(2)}))`;
}

/**
 * The line under a figure. It grows with the figure's ceiling and the cell, so beside a stage's huge number it
 * is not a footnote; on a board it stays the label size.
 */
export const COMPARE_TEXT =
  'text-label [--compare:max(var(--text-label),min(2.2cqi,calc(var(--figure-max,64px)*0.115)))] text-(length:--compare)';

/** A large figure's whole part and, small, what follows the point. In a narrow lead tile it is too small to be tinted: a paler one would not be read on the brand's colour. */
export function Split({ whole, fraction }: { whole: string; fraction: string }) {
  return (
    <>
      {whole}
      {fraction !== '' && <span className="text-[length:0.46em] font-medium opacity-80 @max-[360px]:in-data-lead:opacity-100">{fraction}</span>}
    </>
  );
}

interface FigureProps {
  cell: Cell;
  money: boolean;
  /** Shrinks to its cell: by its own width, or by that of the widest it shares its size with, in em. */
  fit?: boolean | number;
}

/**
 * A cell as a figure: grouped digits as they are read, NULL marked, an amount with the currency's sign. One that fills its
 * cell writes a large amount's fraction small, so the eye takes the amount first.
 */
export function Figure({ cell, money, fit = false }: FigureProps) {
  const text = formatFigure(cell);
  const exact = formatCell(cell);
  const title = text === exact ? undefined : exact;
  const amount = money && isNumericCell(cell);
  if (fit === false) {
    return <span title={title}>{amount ? <Amount>{text}</Amount> : text}</span>;
  }
  const [whole, fraction] = isNumericCell(cell) ? splitFraction(text) : [text, ''];
  const written = <Split whole={whole} fraction={fraction} />;
  const em = fit === true ? figureEm(whole, fraction, amount) : fit;
  return <span title={title} style={{ fontSize: fitToCell(em) }}>{amount ? <Amount>{written}</Amount> : written}</span>;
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

/** A card's leading figure grows with its container up to `--figure-max`: a one-row cell's 64px unless a taller card or a stage raises it. */
export const LEAD_FIGURE = 'font-figure text-[length:clamp(28px,20cqi,var(--figure-max,64px))] leading-[1.08] font-bold';

/**
 * The KPI's big figure: ink, muted when NULL. The figures of a row are one size; `--figure-align` centres one
 * where it stands alone.
 */
export function KpiFigure({ cell, money, centred = false }: { cell: Cell; money: boolean; centred?: boolean }) {
  return (
    <span
      // A date is words, which read in the page's own direction.
      dir={cell === null || isNumericCell(cell) ? 'ltr' : 'auto'}
      className={`${centred ? 'self-center' : 'mt-2.5 [align-self:var(--figure-align,flex-start)] max-phone:mt-1'} ${LEAD_FIGURE} ${cell === null ? 'text-muted' : ''}`}
    >
      <Figure cell={cell} money={money} fit />
    </span>
  );
}

const TONE_CLASS = { good: 'text-up', bad: 'text-down', flat: 'text-muted' } as const;

interface CompareProps {
  change: number;
  better?: Better;
  previous: Cell;
  money: boolean;
  /** "in November": when the previous figure is of, where the card knows it. */
  when?: string;
}

/**
 * What the figure is measured against, as one sentence: "أعلى بـ2.8% من 245,285.91 في نوفمبر". The words say which
 * way it moved, and their colour whether that is good news (`better`).
 */
export function KpiCompare({ change, better = 'up', previous, money, when }: CompareProps) {
  const [before = '', after = ''] = t(change < 0 ? 'kpi.lower' : 'kpi.higher').split('{change}');
  return (
    <p className={`mt-2 text-muted text-balance [text-align:var(--figure-text,start)] ${COMPARE_TEXT}`}>
      {change === 0 ? (
        t('kpi.unchanged')
      ) : (
        <span className={`font-semibold whitespace-nowrap ${TONE_CLASS[changeTone(change, better)]}`}>
          {before}
          <span dir="ltr" className="inline-block">
            {formatChange(change)}
          </span>
          {after}
        </span>
      )}{' '}
      {/* "من" and its amount move to the next line together, so an amount never stands alone on one. */}
      <span className="whitespace-nowrap">
        {change !== 0 && `${t('kpi.than')} `}
        <span dir="ltr" className="inline-block">
          <Figure cell={previous} money={money} />
        </span>
      </span>
      {when !== undefined && ` ${when}`}
    </p>
  );
}

/**
 * A filled triangle and the signed change, coloured by whether the change is
 * good news (`better`) and named, never colour alone. The triangle always
 * points the way the number moved.
 */
export function KpiChange({ change, better = 'up' }: { change: number; better?: Better }) {
  if (change === 0) {
    return (
      <span dir="ltr" className="font-figure text-[length:1em] font-medium text-muted">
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
      className={`inline-flex items-center gap-0.75 font-figure text-[length:1em] font-medium ${TONE_CLASS[changeTone(change, better)]}`}
    >
      <Triangle up={up} />
      {formatPercent(change)}
    </span>
  );
}
