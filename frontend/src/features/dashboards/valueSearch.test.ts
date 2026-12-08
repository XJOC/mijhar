import { describe, expect, it } from 'vitest';

import { foldText, markParts, searchOptions } from './valueSearch';

const options = (...labels: string[]) => labels.map((label) => ({ value: label, label }));
const labelsOf = (hits: ReturnType<typeof searchOptions>) => hits.map((hit) => hit.option.label);

describe('foldText', () => {
  it('drops tashkeel and tatweel and unifies the letter forms', () => {
    expect(foldText('أَحْمَد').text).toBe('احمد');
    expect(foldText('إيمان آمنة').text).toBe('ايمان امنه');
    expect(foldText('مَـكّة').text).toBe('مكه');
    expect(foldText('موسى').text).toBe('موسي');
  });

  it('keeps a map from each folded letter to its place in the text', () => {
    expect(foldText('أَب').map).toEqual([0, 2]);
  });
});

describe('searchOptions', () => {
  it('keeps every option in order for an empty query', () => {
    const hits = searchOptions(options('ب', 'أ'), '  ');
    expect(labelsOf(hits)).toEqual(['ب', 'أ']);
    expect(hits[0]?.marks).toEqual([]);
  });

  it('ignores hamza forms, tashkeel and a leading ال in the query', () => {
    const all = options('الرياض', 'أحمد', 'الخبر');
    expect(labelsOf(searchOptions(all, 'احمد'))).toEqual(['أحمد']);
    expect(labelsOf(searchOptions(all, 'الرياض'))).toEqual(['الرياض']);
    expect(labelsOf(searchOptions(all, 'خبر'))).toEqual(['الخبر']);
  });

  it('keeps ال on a short query word', () => {
    expect(labelsOf(searchOptions(options('الد', 'دا'), 'الد'))).toEqual(['الد']);
  });

  it('ranks the start of the name, then the start of a word, then anywhere', () => {
    const all = options('عبدمم', 'شارع دمشق', 'دمام');
    expect(labelsOf(searchOptions(all, 'دم'))).toEqual(['دمام', 'شارع دمشق', 'عبدمم']);
  });

  it('keeps the list order inside one rank', () => {
    expect(labelsOf(searchOptions(options('دمام', 'دمشق'), 'دم'))).toEqual(['دمام', 'دمشق']);
  });

  it('needs every word of the query to match', () => {
    const all = options('خميس مشيط', 'خميس');
    expect(labelsOf(searchOptions(all, 'مشيط خميس'))).toEqual(['خميس مشيط']);
    expect(searchOptions(all, 'خميس جدة')).toEqual([]);
  });

  it('gives no hit when nothing matches', () => {
    expect(searchOptions(options('الرياض'), 'جدة')).toEqual([]);
  });
});

describe('markParts', () => {
  it('splits the original text at the matched letters, whatever was folded away', () => {
    const [hit] = searchOptions(options('مُحَمَّد علي'), 'محمد');
    expect(hit).toBeDefined();
    expect(markParts('مُحَمَّد علي', hit?.marks ?? [])).toEqual([
      { text: 'مُحَمَّد', hit: true },
      { text: ' علي', hit: false },
    ]);
  });

  it('is one plain part without marks', () => {
    expect(markParts('جدة', [])).toEqual([{ text: 'جدة', hit: false }]);
  });
});
