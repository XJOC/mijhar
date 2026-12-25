import { afterEach, describe, expect, test, vi } from 'vitest';

import { oneLine, sentenceOf } from './sentence';
import { DATABASES, grants, INDEX } from './testTree';

const say = (...args: Parameters<typeof grants>) => sentenceOf(INDEX, DATABASES, grants(...args));
const line = (...args: Parameters<typeof grants>) => oneLine(INDEX, DATABASES, grants(...args));

describe('the role sentence', () => {
  test('names a project as one, and says what is under it', () => {
    expect(say({ 1: 'view', 11: 'build' }, [1])).toEqual({
      views: 'يشاهد مشروع «Shop» وكل ما تحته',
      builds: 'يبني في «Sales» وما تحته',
      browses: 'يستخدم قاعدة «Production»',
    });
    expect(say({ 12: 'view' }).views).toBe('يشاهد «Customers»');
  });

  test('names two and counts from three', () => {
    expect(say({ 12: 'view', 21: 'view' }).views).toBe('يشاهد «Customers» و«Stock» وما تحتهما');
    expect(say({ 1: 'view', 2: 'view', 3: 'view' }).views).toBe('يشاهد 3 مجلدات وما تحتها');
    expect(say({ 12: 'build', 21: 'build' }).builds).toBe('يبني في «Customers» و«Stock»');
    expect(say({ 12: 'build', 21: 'build', 3: 'build' }).builds).toBe('يبني في 3 مجلدات');
    expect(say({}, [1, 2]).browses).toBe('يستخدم قاعدتي «Production» و«Archive»');
  });

  test('is empty where there is nothing', () => {
    expect(say()).toEqual({ views: '', builds: '', browses: '' });
  });
});

describe('the sentence as one line', () => {
  afterEach(() => {
    vi.stubGlobal('navigator', { languages: ['ar'], language: 'ar' });
    vi.resetModules();
  });

  test('has one capital, at its start', async () => {
    vi.stubGlobal('navigator', { languages: ['en'], language: 'en' });
    vi.resetModules();
    const english = await import('./sentence');
    expect(english.oneLine(INDEX, DATABASES, grants({ 1: 'view', 11: 'build' }, [1]))).toBe('Views the project “Shop” and everything under it, builds in “Sales” and what is under it, uses “Production”');
  });

  test('joins its parts', () => {
    expect(line({ 1: 'view', 11: 'build' }, [1])).toBe('يشاهد مشروع «Shop» وكل ما تحته، ويبني في «Sales» وما تحته، ويستخدم قاعدة «Production»');
  });

  test('names a folder viewed and built once', () => {
    expect(line({ 2: 'build' })).toBe('يشاهد مشروع «Warehouse» كله ويبني فيه');
    expect(line({ 12: 'build' })).toBe('يشاهد «Customers» ويبني فيه');
  });

  test('says that a role gives nothing', () => {
    expect(line()).toBe('لا يعطي شيئاً بعد');
  });
});

test('selected fields allow browsing and export even when the administrator sees all fields', () => {
  const databases = DATABASES.map((db) => ({ ...db, field_scope: 'all' as const }));
  const role = { ...grants({}, [1]), builderOnly: new Set([1]), scopes: new Map([[1, 'selected' as const]]) };
  expect(oneLine(INDEX, databases, role)).toBe('يتصفّح أعمدة مختارة من «Production» وينزّلها فقط');
  expect(sentenceOf(INDEX, databases, { ...role, databases: new Set([1, 2]), builderOnly: new Set([1, 2]) }).browses)
    .toBe('يستخدم قاعدة «Archive» دون كتابة SQL، ويتصفّح أعمدة مختارة من «Production» وينزّلها فقط');
});

test('a hold on SQL names its databases only when others are used freely', () => {
  const held = (...ids: number[]) => sentenceOf(INDEX, DATABASES, { ...grants({}, [1, 2]), builderOnly: new Set(ids) }).browses;
  expect(held(1, 2)).toBe('يستخدم قاعدتي «Production» و«Archive» دون كتابة SQL');
  expect(held(1)).toBe('يستخدم قاعدتي «Production» و«Archive»، دون كتابة SQL على «Production»');
});

test('a suspended grant is not counted as usable', () => {
  const databases = DATABASES.map((db) => ({ ...db, field_suspended: true }));
  expect(oneLine(INDEX, databases, grants({}, [1]))).toBe('الوصول إلى «Production» معلّق الآن عن الجميع');
});
