import { describe, expect, test } from 'vitest';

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
