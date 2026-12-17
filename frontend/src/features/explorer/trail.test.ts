import { describe, expect, it } from 'vitest';

import { MAX_TRAIL, popTrail, pushTrail, readTrail } from './trail';

const scope = { revision: 'session-a', projectId: 1 };

describe('readTrail', () => {
  it('is empty for an entry without one', () => {
    expect(readTrail(null, scope)).toEqual([]);
    expect(readTrail(undefined, scope)).toEqual([]);
    expect(readTrail({ other: 1 }, scope)).toEqual([]);
  });

  it('refuses a malformed trail even with a current stamp', () => {
    for (const explorerTrail of ['x', ['a', 2], ['/data/1/a', 2], Array<string>(MAX_TRAIL + 1).fill('/data/1/a')]) {
      expect(readTrail({ ...scope, explorerTrail }, scope)).toBeNull();
    }
  });

  it('reads a trail it wrote', () => {
    const state = pushTrail(['/data/1/a'], '/data/1/b', scope);
    expect(readTrail(state, scope)).toEqual(['/data/1/a', '/data/1/b']);
  });

  it('rejects legacy, stale, unavailable and cross-project history', () => {
    const state = pushTrail([], '/data/1/a', scope);
    expect(readTrail(scope, scope)).toBeNull();
    expect(readTrail({ explorerTrail: state.explorerTrail }, scope)).toBeNull();
    expect(readTrail(state, null)).toBeNull();
    expect(readTrail(state, { ...scope, revision: 'session-b' })).toBeNull();
    expect(readTrail(state, { ...scope, projectId: 2 })).toBeNull();
    for (const path of ['/data/10/a', '/data/1/../b', '/data/1/%2e%2e', '//outside', '/data/1/']) {
      expect(readTrail({ ...state, explorerTrail: [path, '/data/1/b'] }, scope)).toBeNull();
    }
  });
});

describe('pushTrail and popTrail', () => {
  it('go back to the table before, carrying the rest of the trail', () => {
    const state = pushTrail(['/data/1/a'], '/data/1/b?page=2', scope);
    expect(popTrail(state.explorerTrail, scope)).toEqual({
      to: '/data/1/b?page=2',
      state: { ...scope, explorerTrail: ['/data/1/a'] },
    });
  });

  it('has nowhere to go from an empty trail', () => {
    expect(popTrail([], scope)).toBeNull();
  });

  it('keeps only the last steps', () => {
    let trail: string[] = [];
    for (let step = 0; step < MAX_TRAIL + 5; step += 1) {
      trail = pushTrail(trail, `/t${String(step)}`, scope).explorerTrail;
    }
    expect(trail).toHaveLength(MAX_TRAIL);
    expect(trail[0]).toBe('/t5');
    expect(trail.at(-1)).toBe(`/t${String(MAX_TRAIL + 4)}`);
  });
});
