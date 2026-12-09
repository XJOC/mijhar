import { describe, expect, it } from 'vitest';

import type { DashboardFilter, VisualConfig } from '../../api/types';
import { clickAllowed, connectionLine, hasMarks, rowsColumnCheck, withClick } from './rowsSource';
import { setKpiMode, visualFor } from './typeConfig';

const city: DashboardFilter = { name: 'city', label: 'المدينة', kind: 'text', multiple: false, allowed_values: [] };
const visual: VisualConfig = { x: 'city', y: ['n'], money: [] };

describe('the click switch', () => {
  it('is on unless the card says off, and off is the only thing saved', () => {
    expect(clickAllowed(visual)).toBe(true);
    expect(clickAllowed({ ...visual, click: 'auto' })).toBe(true);
    expect(clickAllowed({ ...visual, click: 'off' })).toBe(false);
    expect(withClick(visual, false).click).toBe('off');
    expect('click' in withClick({ ...visual, click: 'off' }, true)).toBe(false);
  });

  it('survives changing the chart type and the KPI mode', () => {
    const off: VisualConfig = { ...visual, click: 'off' };
    expect(visualFor('bar', off).click).toBe('off');
    expect(visualFor('pie', off).click).toBe('off');
    expect(setKpiMode(off, 'single').click).toBe('off');
    expect('click' in visualFor('bar', visual)).toBe(false);
  });

  it('leaves out the types that have no marks', () => {
    expect(hasMarks('bar')).toBe(true);
    expect(hasMarks('table')).toBe(true);
    expect(hasMarks('kpi')).toBe(false);
    expect(hasMarks('gauge')).toBe(false);
  });
});

describe('the connection line', () => {
  it('names the filter that has the column name, or says none does', () => {
    expect(connectionLine('city', [city])).toEqual({ key: 'editor.click_filters', values: { column: 'city', filter: 'المدينة' } });
    expect(connectionLine('region', [city])).toEqual({ key: 'editor.click_no_filter', values: { column: 'region' } });
    expect(connectionLine(null, [city])).toBeNull();
  });
});

describe('the rows query check', () => {
  it('says whether the preview result holds the clicked column', () => {
    const result = { columns: ['id', 'city'], rows: [], truncated: false };
    expect(rowsColumnCheck(result, 'city')).toBe(true);
    expect(rowsColumnCheck(result, 'region')).toBe(false);
    expect(rowsColumnCheck(null, 'city')).toBeNull();
    expect(rowsColumnCheck(result, null)).toBeNull();
  });
});
