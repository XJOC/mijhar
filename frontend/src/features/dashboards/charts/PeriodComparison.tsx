import type { ReactNode } from 'react';

import { Amount } from '../../../components/Amount';
import { DATE_LOCALE, language, NUMBER_LOCALE, t } from '../../../i18n';
import { figureEm, splitFraction } from './figureWidth';
import { formatFixed, formatPercent, readPlaces } from './format';
import { COMPARE_TEXT, fitToCell, LEAD_FIGURE, Split, Triangle } from './kpiParts';
import type { KpiPeriods } from './kpiPeriods';

type WithTotal = Extract<KpiPeriods, { current: number }>;
type Compared = Extract<WithTotal, { difference: number }>;

const REASONS = {
  waiting: 'timeCard.waiting',
  no_match: 'timeCard.noMatch',
  invalid_period: 'timeCard.invalidPeriod',
  invalid_time: 'timeCard.invalidTime',
  invalid_custom: 'timeCard.invalidCustom',
  overlap: 'timeCard.overlap',
  out_of_coverage: 'timeCard.outside',
  invalid_series: 'timeCard.invalidSeries',
  truncated: 'timeCard.truncated',
  overflow: 'timeCard.overflow',
  missing_current: 'timeCard.missingCurrent',
} as const;

/** What explains the figure, small on a board and set to be read on a page of its own. */
export const PERIOD_NOTE = 'text-label in-[.answer-stage]:text-body';

const TONE = { good: 'text-up', bad: 'text-down', flat: 'text-muted' };
const VERDICT = { good: 'timeCard.good', bad: 'timeCard.bad', flat: 'timeCard.flat' } as const;

// These dates already name civil days on the board. Never shift them to the reader's zone.
const date = new Intl.DateTimeFormat(DATE_LOCALE, {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
});
const duration = new Intl.NumberFormat(language.code, {
  style: 'unit', unit: 'day', unitDisplay: 'long', numberingSystem: 'latn',
});
const percent = new Intl.NumberFormat(NUMBER_LOCALE, {
  style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: 'exceptZero',
});

/** To a tenth of a percent, or from its first digit where that would say nothing changed. */
function percentText(change: number): string {
  return change !== 0 && Math.abs(change) < 0.0005 ? formatPercent(change) : percent.format(change).replace('-', '−');
}

/** The comparison's amounts with as many digits each: few to be read at a glance, and all of them where the sum is shown. */
function amounts({ current, base, difference }: Compared, places: number) {
  return {
    current: formatFixed(current, places),
    base: formatFixed(base, places),
    difference: (difference > 0 ? '+' : '') + formatFixed(difference, places),
  };
}

function FormattedValue({ text, money }: { text: ReactNode; money: boolean }) {
  return money ? <Amount><span className="whitespace-normal">{text}</span></Amount> : text;
}

/** The period's total, as every card's figure is written, except that a very long one wraps before it is too small to read. */
function Total({ text, money }: { text: string; money: boolean }) {
  const [whole, fraction] = splitFraction(text);
  return (
    <bdi dir="ltr" className={`mt-2.5 self-start max-phone:mt-1 ${LEAD_FIGURE}`}>
      <span style={{ fontSize: `max(1rem, ${fitToCell(figureEm(whole, fraction, money))})` }}>
        <FormattedValue text={<Split whole={whole} fraction={fraction} />} money={money} />
      </span>
    </bdi>
  );
}

/** One wrapping line, so in a narrow card the judgement and the baseline it is measured against share a row. */
function Change({ periods, difference, ratio, base, money }: {
  periods: Compared; difference: string; ratio: string | null; base: string; money: boolean;
}) {
  const { tone } = periods;
  const up = periods.difference > 0;
  return (
    <p className={`flex flex-wrap items-center gap-x-[0.5em] gap-y-0.5 font-medium ${COMPARE_TEXT} ${TONE[tone]}`}>
      {periods.difference !== 0 && (
        <span className="inline-flex items-center gap-1">
          <Triangle up={up} />
          {/* In a narrow card the triangle and the sign say it, and the word would push the baseline out of sight. */}
          <span className="@max-[280px]:sr-only">{t(up ? 'kpi.up' : 'kpi.down')}</span>
        </span>
      )}
      <bdi dir="ltr" className="font-figure">
        <FormattedValue text={difference} money={money} />
      </bdi>
      {ratio !== null && <bdi dir="ltr" className="font-figure">{ratio}</bdi>}
      <span>{t(VERDICT[tone])}</span>
      <span className="font-normal text-muted">
        {t('kpi.versus')}{' '}
        <bdi dir="ltr" className="font-figure text-ink-2">
          <FormattedValue text={base} money={money} />
        </bdi>
      </span>
    </p>
  );
}

function Bars({ periods }: { periods: WithTotal }) {
  const { currentRange, baseRange, current, base } = periods;
  // Include zero on both tracks. Mixed signs extend in opposite directions from the same origin.
  const low = Math.min(0, current, base ?? 0);
  const high = Math.max(0, current, base ?? 0);
  const span = high - low || 1;
  const rows = [
    { label: 'timeCard.current', range: currentRange, value: current, color: 'bg-series-1' },
    { label: 'timeCard.base', range: baseRange, value: base, color: 'bg-prev' },
  ] as const;
  return (
    <div className={`grid gap-1.5 text-ink-2 in-[.answer-stage]:max-w-160 in-[.answer-stage]:gap-3 ${PERIOD_NOTE}`}>
      {rows.map(({ label, range, value, color }) => (
        <div key={label}>
          <p className="flex flex-wrap justify-between gap-x-2">
            <span>{t(label)}</span>
            <bdi>{date.formatRange(Date.parse(range.start), Date.parse(range.last))}</bdi>
          </p>
          {value !== null && (
            <div aria-hidden="true" className="relative mt-0.5 h-1.5 rounded-hair bg-grid/40 in-[.answer-stage]:h-2.5">
              <div
                className={`absolute h-full rounded-hair ${color}`}
                style={{
                  insetInlineStart: `${(Math.min(0, value) - low) / span * 100}%`,
                  width: `${Math.abs(value) / span * 100}%`,
                }}
              />
              {low < 0 && high > 0 && (
                <div className="absolute -inset-y-0.5 w-px bg-muted" style={{ insetInlineStart: `${-low / span * 100}%` }} />
              )}
            </div>
          )}
        </div>
      ))}
      {periods.excluded.map((day) => (
        <p key={day}>{t('timeCard.excluded').replace('{date}', date.format(Date.parse(day)))}</p>
      ))}
    </div>
  );
}

function Calculation({ current, base, difference, ratio }: {
  current: string; base: string; difference: string; ratio: string | null;
}) {
  const subtrahend = base.startsWith('−') ? `(${base})` : base;
  return (
    <details className="in-[.answer-stage]:max-w-160" onKeyDown={(event) => {
      if (event.key !== 'Escape' || !event.currentTarget.open) return;
      event.stopPropagation();
      event.currentTarget.open = false;
      event.currentTarget.querySelector('summary')?.focus();
    }}>
      <summary className="scroll-my-2 max-phone:scroll-mt-16 max-[320px]:scroll-mt-28 min-h-11 cursor-pointer rounded-sm py-2.5 text-control font-medium text-accent-text hover:bg-panel-2 focus-visible:-outline-offset-2">
        {t('timeCard.details')}
      </summary>
      <p>{t('timeCard.difference')}</p>
      <p>
        <bdi dir="ltr" className="font-figure text-figure">
          {`${current} − ${subtrahend} = ${difference}`}
        </bdi>
      </p>
      {ratio !== null && (
        <>
          <p className="mt-2">{t('timeCard.percentage')}</p>
          <p>
            <bdi dir="ltr" className="font-figure text-figure">
              {`${difference} ÷ |${base}| × 100 ≈ ${ratio}`}
            </bdi>
          </p>
        </>
      )}
    </details>
  );
}

/** What changed, the judgement and what it is measured against lead, so a one-row card shows them unscrolled. */
export function PeriodComparison({ periods, money, decimals, caption = null }: {
  periods: KpiPeriods; money: boolean; decimals: number; caption?: ReactNode;
}) {
  if (!('current' in periods) || periods.current === null) {
    return <p role="status" className="wrap-anywhere text-body text-ink-2">{t(REASONS[periods.status])}</p>;
  }
  // An unrepresentable scale must not silently change the displayed amounts.
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 100) {
    return <p role="status" className="wrap-anywhere text-body text-ink-2">{t('timeCard.overflow')}</p>;
  }

  const places = Math.min(decimals, readPlaces(Math.abs(periods.current)));
  const compared = periods.status === 'missing_base' ? null : periods;
  const ratio = compared === null || compared.change === null ? null : percentText(compared.change);
  return (
    <div className="flex min-w-0 flex-col gap-1.5 wrap-anywhere text-body tabular-nums in-[.answer-stage]:gap-3">
      <Total text={formatFixed(periods.current, places)} money={money} />
      {compared ? <Change periods={compared} {...amounts(compared, places)} ratio={ratio} money={money} /> : <p>{t('timeCard.missingBase')}</p>}
      {periods.status === 'zero_base' && <p>{t('timeCard.zeroBase')}</p>}
      <p className={`text-muted ${PERIOD_NOTE}`}>{t('timeCard.total').replace('{days}', duration.format(periods.days))}</p>
      {caption}
      <Bars periods={periods} />
      {compared && <Calculation {...amounts(compared, decimals)} ratio={ratio} />}
    </div>
  );
}
