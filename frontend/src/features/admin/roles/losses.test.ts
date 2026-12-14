import { expect, test } from 'vitest';

import { lossesOf, lossSentence } from './losses';
import { DATABASES, grants, INDEX } from './testTree';

const lost = (saved: Parameters<typeof grants>, draft: Parameters<typeof grants>) => lossesOf(INDEX, DATABASES, grants(...saved), grants(...draft));

test('a loss is named at the highest folder it is lost at', () => {
  expect(lost([{ 1: 'view', 11: 'build' }, [1]], [{ 1: 'view' }, [1]])).toEqual(['البناء في «Sales»']);
  expect(lost([{ 1: 'build' }], [{}])).toEqual(['رؤية «Shop»']);
  expect(lost([{ 1: 'view', 2: 'view' }, [1]], [{ 2: 'view' }])).toEqual(['رؤية «Shop»', 'استخدام «Production»']);
});

test('more than two folders are counted', () => {
  expect(lost([{ 12: 'view', 21: 'view', 3: 'view' }], [{}])).toEqual(['رؤية 3 مجلدات']);
});

test('a grant moved up, or one that gives more, loses nothing', () => {
  expect(lost([{ 12: 'view' }], [{ 1: 'view' }])).toEqual([]);
  expect(lost([{ 1: 'view' }], [{ 1: 'build' }, [1]])).toEqual([]);
});

test('the sentence needs both holders and a loss', () => {
  expect(lossSentence(3, ['رؤية «Stock»', 'البناء في «Sales»'])).toBe('عند الحفظ يفقد 3 أشخاص: رؤية «Stock» والبناء في «Sales».');
  expect(lossSentence(1, ['رؤية «Stock»'])).toBe('عند الحفظ يفقد شخص واحد: رؤية «Stock».');
  expect(lossSentence(0, ['رؤية «Stock»'])).toBe('');
  expect(lossSentence(2, [])).toBe('');
});

test('a downgrade names the lost SQL permission without counting table access as lost', () => {
  const full = grants({ 1: 'build' }, [1, 2]);
  const limited = { ...full, builderOnly: new Set([1]) };
  expect(lossesOf(INDEX, DATABASES, full, limited)).toEqual(['كتابة SQL على «Production»']);
  expect(lossesOf(INDEX, DATABASES, limited, full)).toEqual([]);
});
