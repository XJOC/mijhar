import { describe, expect, it } from 'vitest';

import { steppedTab } from './EditorTabs';

const TABS = ['sql', 'extra', 'rows'] as const;

describe('the keys of an editor’s tabs', () => {
  it('move with the reading direction and wrap at the ends', () => {
    expect(steppedTab(TABS, 'sql', 'ArrowLeft', true)).toBe('extra');
    expect(steppedTab(TABS, 'sql', 'ArrowRight', true)).toBe('rows');
    expect(steppedTab(TABS, 'sql', 'ArrowRight', false)).toBe('extra');
    expect(steppedTab(TABS, 'rows', 'ArrowLeft', true)).toBe('sql');
  });

  it('jump to the ends and leave every other key alone', () => {
    expect(steppedTab(TABS, 'extra', 'Home', true)).toBe('sql');
    expect(steppedTab(TABS, 'extra', 'End', true)).toBe('rows');
    expect(steppedTab(TABS, 'extra', 'Enter', true)).toBeNull();
  });
});
