import { describe, expect, it } from 'vitest';

import { dashboardPath, dashboardQueryKey, peekQueryKey } from './useDashboard';

describe('dashboardPath', () => {
  it('opens the dashboard, which the server notes as viewed', () => {
    expect(dashboardPath(7, false)).toBe('/dashboards/7');
  });

  it('peeks without being noted as an opening', () => {
    expect(dashboardPath(7, true)).toBe('/dashboards/7?peek=1');
  });

  it('keeps a peek apart from an opening in the cache but under the same reload prefix', () => {
    expect(peekQueryKey(7)).not.toEqual(dashboardQueryKey(7));
    expect(peekQueryKey(7).slice(0, 2)).toEqual(dashboardQueryKey(7));
  });
});
