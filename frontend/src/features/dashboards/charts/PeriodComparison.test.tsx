import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import { t } from '../../../i18n';
import { computeKpiPeriods, type KpiPeriodOptions, type KpiPeriods } from './kpiPeriods';
import { Triangle } from './kpiParts';
import { PeriodComparison } from './PeriodComparison';

const february: KpiPeriodOptions = {
  start: '2024-02-01', endExclusive: '2024-03-01', comparison: 'previous',
  timeZone: 'UTC', executedAt: '2024-02-29T21:30Z',
  coverage: { start: '2023-01-01', endExclusive: '2024-03-02' },
};

function days(month: string, count: number, value: number) {
  return Array.from({ length: count }, (_, index) => ({
    label: `${month}-${String(index + 1).padStart(2, '0')}`, value,
  }));
}

const shipping = [...days('2024-01', 31, 1000), ...days('2024-02', 29, 800)];

function render(periods: KpiPeriods, money = false, decimals = 0) {
  return renderToStaticMarkup(<PeriodComparison periods={periods} money={money} decimals={decimals} />);
}

test('closed days lead with the total, then the signed fall and a verdict independent of direction', () => {
  const down = render(computeKpiPeriods(shipping, february, 'down'));
  expect(down).toMatch(/22,400.*انخفاض.*−5,600.*−20\.0%.*تحسّن/s);
  expect(down).toContain('text-up');
  // The judgement comes before what it is measured against, so a short card shows it unscrolled.
  expect(down).toMatch(/22,400.*انخفاض.*تحسّن.*مقابل.*28,000.*مجموع الأيام/s);
  expect(down).toContain('28 يوم');
  expect(down).toContain('1–28 فبراير 2024');
  expect(down).toContain('4–31 يناير 2024');
  expect(down).not.toContain('29 فبراير');
  expect(down).toContain('width:80%');
  expect(down).toContain('width:100%');
  const up = render(computeKpiPeriods(shipping, february, 'up'));
  expect(up).toMatch(/انخفاض.*−5,600.*−20\.0%.*تراجع/s);
  expect(up).toContain('text-down');
  const arrow = renderToStaticMarkup(<Triangle up={false} />);
  expect(down).toContain(arrow);
  expect(up).toContain(arrow);
});

test('the total stays on one line of a narrow card, no smaller than the text under it', () => {
  const size = (periods: KpiPeriods, money: boolean) => /<bdi[^>]*><span style="font-size:([^"]*)">/.exec(render(periods, money, 2))?.[1];
  const periods = computeKpiPeriods(shipping, february, 'up');
  // "22,400" at the figure's size and ".00" at under half of it, and an amount leaves room for the riyal symbol.
  expect(size(periods, false)).toMatch(/^max\(1rem, min\(1em, calc\(.*100cqi.* \/ 3\.66\)\)\)$/);
  expect(size(periods, true)).toContain('/ 4.45)');
});

function single(current: number, base: number) {
  return computeKpiPeriods(
    [{ label: '2024-02-01', value: current }, { label: '2024-01-31', value: base }],
    { ...february, endExclusive: '2024-02-02' },
  );
}

test('negative amounts keep their signs, riyal and scale, and the disclosure explains the absolute denominator', () => {
  const html = render(single(-80, -100), true, 2);
  expect(html).toContain(t('money.riyal'));
  expect(html).toMatch(/dir="ltr"[^>]*>[^<]*\+20\.0%/);
  expect(html).toMatch(/ارتفاع.*\+20\.00.*تحسّن/s);
  expect(html).toMatch(/<details[^>]*><summary[^>]*>كيف حُسب التغيّر؟<\/summary>/);
  expect(html).not.toMatch(/<details[^>]* open/);
  expect(html).toContain('−80.00 − (−100.00) = +20.00');
  expect(html).toContain('+20.00 ÷ |−100.00| × 100 ≈ +20.0%');
});

test('the change at a half-tenth boundary is rounded only when shown', () => {
  const html = render(single(100.05, 100), false, 2);
  expect(html).toMatch(/100\.05.*100\.00.*\+0\.05.*\+0\.1%/s);
  expect(html).toContain('+0.05 ÷ |100.00| × 100 ≈ +0.1%');
});

test('the amounts are short at a glance, and the sum that explains them has every digit', () => {
  const html = render(single(10.0049, 5.0051), false, 4);
  expect(html).toMatch(/>10<span[^>]*>\.00<\/span>|>10\.00</);
  expect(html).toContain('10.0049 − 5.0051 = +4.9998');
  expect(html).not.toContain('10.00 − 5.01');
});

test('a change too small for a tenth of a percent is still a change', () => {
  const html = render(single(100030, 100000));
  expect(html).toContain('+0.03%');
  expect(html).not.toContain('0.0%');
});

test('a scale outside the formatter range cannot throw or display an approximate comparison', () => {
  const html = render(single(123, 456), false, 101);
  expect(html).toContain(t('timeCard.overflow'));
  expect(html).not.toMatch(/123|456|<details/);
});

test('the bars share a zero even when amounts are on opposite sides of it', () => {
  const html = render(single(-10, 30));
  expect(html).toContain('inset-inline-start:0%;width:25%');
  expect(html).toContain('inset-inline-start:25%;width:75%');
  expect(html).toContain('−133.3%');
  expect(html).not.toContain(t('money.riyal'));
});

test('custom dates and the unrounded ratio appear as a single decimal percentage', () => {
  const periods = computeKpiPeriods([...shipping, ...days('2023-12', 31, 900)], {
    ...february, comparison: 'custom', customStart: '2023-12-01',
  }, 'down');
  const html = render(periods);
  expect(html).toContain('1–28 ديسمبر 2023');
  expect(html).toContain('−11.1%');
  expect(html).toContain('25,200');
});

test('annual matching shows the date it omitted and never includes it in the total', () => {
  const periods = computeKpiPeriods([...shipping, ...days('2023-02', 28, 640)], {
    ...february, comparison: 'year', timeZone: 'Asia/Riyadh',
  }, 'down');
  const html = render(periods);
  expect(html).toMatch(/22,400.*ارتفاع.*\+4,480.*\+25\.0%.*تراجع/s);
  expect(html).toContain('1–28 فبراير 2023');
  expect(html).toContain('1–28 فبراير 2024');
  expect(html).toContain('29 فبراير 2024');
  expect(html).not.toContain('23,200');
});

test('an interior leap day missing from the base is named even with March included', () => {
  const periods = computeKpiPeriods([
    { label: '2024-02-28', value: 4 }, { label: '2024-03-01', value: 4 },
    { label: '2025-02-28', value: 5 }, { label: '2025-03-01', value: 5 },
  ], {
    ...february, comparison: 'year', start: '2025-02-28', endExclusive: '2025-03-02',
    executedAt: '2025-03-03T00:00Z', coverage: { start: '2024-02-28', endExclusive: '2025-03-02' },
  });
  const html = render(periods);
  expect(html).toContain('مجموع الأيام المقارَنة · يومان');
  expect(html).toContain('1 مارس 2024');
  expect(html).toContain('29 فبراير 2024');
});

test('a real zero base keeps direction and difference but suppresses the division', () => {
  const html = render(single(22400, 0));
  expect(html).toMatch(/ارتفاع.*\+22,400.*تحسّن/s);
  expect(html).toContain(renderToStaticMarkup(<Triangle up />));
  expect(html).toContain('22,400 − 0 = +22,400');
  expect(html).toContain(t('timeCard.zeroBase'));
  expect(html.replace(/<[^>]+>/g, '')).not.toMatch(/÷|%|Infinity|NaN/);
});

test('equal values are neutral with no arrow, with a percentage only for a nonzero base', () => {
  for (const value of [0, 15]) {
    const html = render(single(value, value));
    expect(html).toContain('ثبات');
    expect(html).toContain(`${value} − ${value} = 0`);
    expect(html).not.toMatch(/<svg|text-up|text-down|NaN|Infinity/);
    expect(html.includes('0.0%')).toBe(value !== 0);
    expect(html.includes(t('timeCard.zeroBase'))).toBe(value === 0);
  }
});

test('a missing base keeps the current total and names the missing range without a bar or judgement for it', () => {
  const html = render(computeKpiPeriods(shipping.filter(({ label }) => label !== '2024-01-10'), february));
  expect(html).toContain('22,400');
  expect(html).toContain('4–31 يناير 2024');
  expect(html).toContain(t('timeCard.missingBase'));
  expect(html).not.toMatch(/bg-prev|<details|<svg|تحسّن|تراجع|ثبات|مقابل|27,000|28,000/);
});

test('missing current days and all blocking states give a reason without totals, maths or stale date ranges', () => {
  const blocked: KpiPeriods[] = [
    computeKpiPeriods(shipping.filter(({ label }) => label !== '2024-02-10'), february),
    { status: 'no_match', excluded: ['2024-02-29'] }, { status: 'waiting' },
    { status: 'invalid_period' }, { status: 'invalid_time' }, { status: 'invalid_custom' },
    { status: 'overlap' }, { status: 'out_of_coverage' }, { status: 'invalid_series' },
    { status: 'truncated' }, { status: 'overflow' },
  ];
  const reasons = blocked.map((periods) => {
    const html = render(periods);
    const message = html.replace(/<[^>]+>/g, '');
    expect(message).toMatch(/[ء-ي]/);
    expect(message).not.toMatch(/[0-9٠-٩%]|NaN|Infinity|_/);
    expect(html).not.toMatch(/<details|<svg|bg-prev|bg-series/);
    return message;
  });
  expect(new Set(reasons).size).toBe(blocked.length);
});
