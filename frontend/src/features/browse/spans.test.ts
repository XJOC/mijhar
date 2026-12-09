import { describe, expect, it } from 'vitest';

import { folderColumns, folderSpan } from './spans';

describe('folderSpan', () => {
  it('takes as many columns as the folder has dashboards, fewer on narrower pages', () => {
    expect(folderSpan(3, false)).toBe('col-span-3 max-sheet:col-span-3 max-[1060px]:col-span-3 max-phone:col-span-1');
    expect(folderSpan(5, false)).toBe('col-span-5 max-sheet:col-span-4 max-[1060px]:col-span-3 max-phone:col-span-1');
  });

  it('never takes more than the five columns, however many dashboards it holds', () => {
    expect(folderSpan(40, false)).toContain('col-span-5 ');
  });

  it('gives an empty folder two columns', () => {
    expect(folderSpan(0, false)).toContain('col-span-2 ');
  });

  it('gives a folder being changed the whole row', () => {
    expect(folderSpan(1, true)).toBe('col-span-full');
  });
});

describe('folderColumns', () => {
  it('matches the span of the section, so no cell is left empty', () => {
    expect(folderColumns(2, false)).toBe('grid-cols-2 max-sheet:grid-cols-2 max-[1060px]:grid-cols-2 max-phone:grid-cols-1');
  });

  it('uses the page grid when the folder has the whole row', () => {
    expect(folderColumns(2, true)).toContain('grid-cols-5');
  });
});
