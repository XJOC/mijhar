import type { Cell } from '../../../api/types';
import { t } from '../../../i18n';

// Latin digits with "," grouping, as the plan writes counts ("5,000"). The
// Arabic locales with Latin digits wrap signs in direction marks; elements
// that show a number set dir="ltr" instead.
export const NUMBER_LOCALE = 'en-US';

const NUMERIC_TEXT = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;

const numberFormat = new Intl.NumberFormat(NUMBER_LOCALE);
const percentFormat = new Intl.NumberFormat(NUMBER_LOCALE, {
  style: 'percent',
  maximumFractionDigits: 1,
  signDisplay: 'exceptZero',
});

/** Text the server sent for a number too large or too precise for a JS number. */
function isNumericText(text: string): text is `${number}` {
  return NUMERIC_TEXT.test(text);
}

/**
 * The cell as a number to draw, or null when it is not one. Numeric text
 * loses digits past double precision here, which no chart could show anyway.
 */
export function toNumber(cell: Cell): number | null {
  if (typeof cell === 'number') {
    return Number.isFinite(cell) ? cell : null;
  }
  if (typeof cell === 'string' && isNumericText(cell)) {
    const value = Number(cell);
    return Number.isFinite(value) ? value : null;
  }
  return null;
}

/** Groups digits. Numeric text is formatted from its own digits, so it is never rounded. */
export function formatNumber(value: number | `${number}`): string {
  return numberFormat.format(value);
}

/** A ratio such as 0.125 as "+12.5%". */
export function formatPercent(ratio: number): string {
  return percentFormat.format(ratio);
}

/** A cell as a person reads it: numbers grouped, text as sent, NULL marked. */
export function formatCell(cell: Cell): string {
  if (cell === null) {
    return t('value.null');
  }
  if (typeof cell === 'number') {
    return Number.isFinite(cell) ? formatNumber(cell) : String(cell);
  }
  if (typeof cell === 'string' && isNumericText(cell)) {
    return formatNumber(cell);
  }
  return String(cell);
}
