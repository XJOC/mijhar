import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { ApiError } from '../../api/client';
import type { QueryResult } from '../../api/types';
import { readValueList } from '../dashboards/valueList';
import type { Preview } from './usePreview';
import { ValuesPreview, ValuesTable } from './ValuesPreview';

type PreviewState = Pick<Preview, 'pending' | 'error' | 'result' | 'ranSql'>;

function preview(state: Partial<PreviewState>): Preview {
  const result = state.result ?? null;
  return {
    run: () => undefined,
    runAsync: () => Promise.resolve(true),
    runSaved: () => undefined,
    reset: () => undefined,
    pending: false,
    error: null,
    result,
    files: null,
    lastGood: result === null ? null : { result, at: 0 },
    ranSql: result === null ? null : 'SELECT 1',
    ...state,
  };
}

function render(state: Partial<PreviewState>, sql = 'SELECT 1'): string {
  return renderToStaticMarkup(<ValuesPreview preview={preview(state)} sql={sql} label="المدينة" multiple />);
}

// Tags leave no space, so a column name inside its own element reads as it does on screen.
const text = (html: string) => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');

function cities(count: number, columns = ['id', 'name']): QueryResult {
  return { columns, rows: Array.from({ length: count }, (_, index) => [index + 1, `مدينة ${String(index + 1)}`]), truncated: false };
}

describe('the values preview', () => {
  it('asks the admin to run it before there is a preview', () => {
    expect(text(render({}))).toContain('لم تُعاين القيم بعد');
  });

  it('shows a skeleton while it runs', () => {
    expect(render({ pending: true })).toContain('aria-busy="true"');
  });

  it('shows the cause of a failed preview and says saving is still allowed, with no code', () => {
    const shown = text(render({ error: new ApiError(504, 'query_timeout') }));
    expect(shown).toContain('استغرق الاستعلام وقتاً أطول من المسموح');
    expect(shown).toContain('يمكنك الحفظ');
    expect(shown).not.toContain('query_timeout');
  });

  it('says which column is sent and which is shown for two columns', () => {
    const shown = text(render({ result: cities(3) }));
    expect(shown).toContain('«id» يُرسل إلى البطاقات، و«name» يظهر للمشاهد');
    expect(shown).toContain('كما يراها المشاهد');
    expect(shown).toContain('مدينة 2');
  });

  it('says the one column does both for a one-column result', () => {
    expect(text(render({ result: { columns: ['city'], rows: [['الرياض']], truncated: false } }))).toContain('عمود واحد «city»');
  });

  it('gives a sentence, and no list, for a result with the wrong number of columns', () => {
    const html = render({ result: cities(3, ['a', 'b', 'c']) });
    expect(text(html)).toContain('عموداً واحداً للقيمة، أو عمودين');
    expect(html).not.toContain('role="tablist"');
  });

  it('warns that a result over 1,000 values keeps the first 1,000', () => {
    expect(text(render({ result: cities(1200) }))).toContain('أول 1,000');
  });

  it('says so when the query returned no values', () => {
    expect(text(render({ result: cities(0) }))).toContain('لم يُرجع قيماً');
  });

  it('dims a preview of older SQL', () => {
    expect(render({ result: cities(2) }, 'SELECT 2')).toContain('opacity-50');
    expect(render({ result: cities(2) }, 'SELECT 1')).not.toContain('opacity-50');
  });
});

describe('the values table', () => {
  function table(count: number, columns?: string[]): string {
    const read = readValueList(cities(count, columns));
    if (!read.ok) {
      throw new Error('expected a list');
    }
    return renderToStaticMarkup(<ValuesTable list={read.list} />);
  }

  it('has a column for what is sent and one for what is shown, the first 8 rows, then a count', () => {
    const shown = text(table(12));
    expect(shown).toContain('يُرسل إلى البطاقات');
    expect(shown).toContain('يظهر للمشاهد');
    expect(shown).toContain('مدينة 8');
    expect(shown).not.toContain('مدينة 9');
    expect(shown).toContain('و4 قيم أخرى');
  });

  it('has one column for a one-column result', () => {
    const shown = text(table(2, ['city']));
    expect(shown).toContain('تُرسل إلى البطاقات وتظهر للمشاهد');
    expect(shown).not.toContain('يظهر للمشاهد ');
  });
});
