import { describe, expect, it } from 'vitest';

import { markParts } from '../dashboards/valueSearch';
import { foldName, matchMarks, matchScore, searchWords } from './matching';

const score = (name: string, query: string) => matchScore(foldName(name), searchWords(query));
const marked = (name: string, query: string) =>
  markParts(name, matchMarks(name, searchWords(query)))
    .map((part) => (part.hit ? `[${part.text}]` : part.text))
    .join('');

describe('matching and ranking', () => {
  it.each<[string, string, string, number | null]>([
    // The folding: marks and tatweel dropped, hamza forms, ta marbuta, alef maqsura.
    ['tashkeel in the name', 'مَبِيعَاتٌ', 'مبيعات', 4],
    ['tashkeel in the query', 'مبيعات', 'مَبِيعَات', 4],
    ['tatweel', 'مبيـــعات', 'مبيعات', 4],
    ['hamza above alef', 'أداء', 'اداء', 4],
    ['hamza below alef', 'إجمالي', 'اجمالي', 4],
    ['alef madda', 'آخر الطلبات', 'اخر', 3],
    ['alef wasla', 'ٱلطلبات', 'الطلبات', 4],
    ['hamza on waw', 'مؤشر', 'موشر', 4],
    ['hamza on ya', 'قائمة', 'قايمه', 4],
    ['ta marbuta typed as ha', 'السلة', 'السله', 4],
    ['alef maqsura typed as ya', 'المبنى', 'مبني', 4],
    // The article.
    ['a leading ال on a long query word', 'مرتجعات الموردين', 'المرتجعات', 3],
    ['ال in the name, not in the query', 'المرتجعات', 'مرتجعات', 4],
    ['ال on a word of the name', 'قيمة المرتجعات', 'مرتجعات', 2],
    ['ال kept on a word of 3 letters', 'دليل', 'الد', null],
    // Every word, in any order.
    ['both words', 'مبيعات الشهر', 'شهر مبيعات', 5],
    ['one word missing', 'مبيعات الشهر', 'مبيعات اليوم', null],
    // `_`, `-` and Latin case.
    ['underscore as a space', 'order_items', 'order items', 5],
    ['hyphen as a space', 'e-mail', 'mail', 2],
    ['an underscore typed', 'order_items', 'order_i', 5],
    ['Latin case', 'Orders', 'orders', 4],
    // The four degrees.
    ['the whole name', 'orders', 'orders', 4],
    ['the start of the name', 'orders_old', 'order', 3],
    ['the start of a word', 'purchase_orders', 'order', 2],
    ['anywhere', 'preorders', 'order', 1],
    ['a later word start beats an earlier middle', 'preorder order', 'order', 2],
    // Nothing typed is no match.
    ['empty query', 'مبيعات', '   ', null],
  ])('%s', (_label, name, query, expected) => {
    expect(score(name, query)).toBe(expected);
  });
});

describe('the matched letters', () => {
  it('weights them in the name as written, with the marks of the last one', () => {
    expect(marked('قِيمَةُ المُرْتَجَعَاتِ', 'مرتجع')).toBe('قِيمَةُ ال[مُرْتَجَعَ]اتِ');
  });

  it('marks each word, and the best place of each', () => {
    expect(marked('order_items', 'items order')).toBe('[order]_[items]');
    expect(marked('preorder order', 'order')).toBe('preorder [order]');
  });

  it('marks nothing for a name that does not hold the words', () => {
    expect(marked('الطلبات', 'مدينة')).toBe('الطلبات');
  });
});
