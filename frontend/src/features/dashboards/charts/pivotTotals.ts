import type { Cell } from '../../../api/types';
import { isDecimalText } from './format';

// Bound the work of parsing a numeric-looking text field before allocating a BigInt.
const MAX_DECIMAL_LENGTH = 1024;

export interface Decimal {
  units: bigint;
  scale: number;
}

/** The API sends exact decimals as text. Only a JS number can print in exponent notation. */
export function pivotValue(cell: Cell | undefined): Decimal | undefined {
  if (typeof cell === 'string') {
    if (cell.length > MAX_DECIMAL_LENGTH || !isDecimalText(cell)) {
      return undefined;
    }
  } else if (typeof cell !== 'number' || !Number.isFinite(cell)) {
    return undefined;
  }

  const [mantissa = '', exponent = '0'] = String(cell).split('e');
  const [whole = '', fraction = ''] = mantissa.split('.');
  const scale = fraction.length - Number(exponent);
  const units = BigInt(whole + fraction);
  return scale < 0 ? { units: units * 10n ** BigInt(-scale), scale: 0 } : { units, scale };
}

/** NULL means no numbers contributed. A zero after cancellation keeps its decimal places. */
export function addValue(sum: Decimal | null, value: Decimal): Decimal {
  if (sum === null) {
    return value;
  }
  const scale = Math.max(sum.scale, value.scale);
  const units = sum.units * 10n ** BigInt(scale - sum.scale) + value.units * 10n ** BigInt(scale - value.scale);
  return { units, scale };
}

/** Rounded as MySQL rounds a DECIMAL, half away from zero, with no double in between. */
export function roundDecimal({ units, scale }: Decimal, places: number): Decimal {
  if (scale <= places) {
    return { units, scale };
  }
  const step = 10n ** BigInt(scale - places);
  const half = step / 2n;
  return { units: (units + (units < 0n ? -half : half)) / step, scale: places };
}

export function decimalText(amount: Decimal | null): string | null {
  if (amount === null) {
    return null;
  }
  const { units, scale } = amount;
  if (scale === 0) {
    return String(units);
  }
  const sign = units < 0n ? '-' : '';
  const digits = String(units < 0n ? -units : units).padStart(scale + 1, '0');
  return sign + digits.slice(0, -scale) + '.' + digits.slice(-scale);
}
