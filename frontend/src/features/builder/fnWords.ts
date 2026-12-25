import type { BuilderMeasure } from '../../api/builder';
import { t, type MessageKey } from '../../i18n';

export type MeasureFn = BuilderMeasure['fn'];

/** What a question can work out, the most asked for first. */
export const MEASURE_FNS: readonly MeasureFn[] = ['count', 'sum', 'avg', 'max', 'min', 'distinct', 'stddev'];

const FN_WORD: Record<MeasureFn, MessageKey> = {
  count: 'builder.fn.count',
  distinct: 'builder.fn.distinct',
  sum: 'builder.fn.sum',
  avg: 'builder.fn.avg',
  stddev: 'builder.fn.stddev',
  min: 'builder.fn.min',
  max: 'builder.fn.max',
};

export function fnWord(fn: MeasureFn): string {
  return t(FN_WORD[fn]);
}
