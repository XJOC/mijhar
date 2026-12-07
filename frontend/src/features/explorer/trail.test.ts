import { describe, expect, it } from 'vitest';

import { MAX_TRAIL, popTrail, pushTrail, readTrail } from './trail';

describe('readTrail', () => {
  it('is empty for an entry without one', () => {
    expect(readTrail(null)).toEqual([]);
    expect(readTrail(undefined)).toEqual([]);
    expect(readTrail({ other: 1 })).toEqual([]);
  });

  it('refuses a malformed trail', () => {
    expect(readTrail({ explorerTrail: 'x' })).toEqual([]);
    expect(readTrail({ explorerTrail: ['a', 2] })).toEqual([]);
  });

  it('reads a trail it wrote', () => {
    expect(readTrail(pushTrail(['/a'], '/b'))).toEqual(['/a', '/b']);
  });
});

describe('pushTrail and popTrail', () => {
  it('go back to the table before, carrying the rest of the trail', () => {
    const state = pushTrail(['/projects/1/tables/a'], '/projects/1/tables/b?page=2');
    expect(popTrail(state.explorerTrail)).toEqual({
      to: '/projects/1/tables/b?page=2',
      state: { explorerTrail: ['/projects/1/tables/a'] },
    });
  });

  it('has nowhere to go from an empty trail', () => {
    expect(popTrail([])).toBeNull();
  });

  it('keeps only the last steps', () => {
    let trail: string[] = [];
    for (let step = 0; step < MAX_TRAIL + 5; step += 1) {
      trail = pushTrail(trail, `/t${String(step)}`).explorerTrail;
    }
    expect(trail).toHaveLength(MAX_TRAIL);
    expect(trail[0]).toBe('/t5');
    expect(trail.at(-1)).toBe(`/t${String(MAX_TRAIL + 4)}`);
  });
});
