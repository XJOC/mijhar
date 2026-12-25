import { expect, test } from 'vitest';

import { addsUp } from './addsUp';

test('sums and counts add up', () => {
  for (const name of ['total', 'sum_total', 'count', 'n', 'orders', 'items_sold', 'مجموع المبلغ', 'عدد الطلبات', 'المبيعات']) {
    expect(addsUp(name), name).toBe(true);
  }
});

test('averages, extremes, shares and distinct counts do not', () => {
  for (const name of ['avg_total', 'max_price', 'min_price', 'distinct_customer_id', 'conversion_rate', 'avgTotal', 'AVG(total)', 'Average order', 'margin pct']) {
    expect(addsUp(name), name).toBe(false);
  }
  for (const name of ['متوسط المبلغ', 'المتوسط', 'معدّل الطلب', 'نسبة الإلغاء', 'أعلى سعر', 'اعلى سعر', 'أكبر قيمة في السعر', 'سعر أقل']) {
    expect(addsUp(name), name).toBe(false);
  }
});

test('a word is read whole', () => {
  // "minutes", "maximal" and a city whose name starts as an average does are other words.
  for (const name of ['minutes', 'rated_orders', 'meaning', 'متوسطات']) {
    expect(addsUp(name), name).toBe(true);
  }
});
