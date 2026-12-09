import { useQuery } from '@tanstack/react-query';

import { apiGet } from '../../api/client';
import type { Settings } from '../../api/navigation';
import type { Layout } from '../../api/types';

export const SETTINGS_KEY = ['settings'] as const;

/** Joined until the settings arrive, which is DESIGN.md's default and the stored one on a new install. */
const DEFAULT_LAYOUT: Layout = 'seamed';

/** The organization's card shape; every board draws its cards with it. */
export function useBoardLayout(): Layout {
  const settings = useQuery({
    queryKey: SETTINGS_KEY,
    queryFn: ({ signal }) => apiGet<Settings>('/settings', signal),
  });
  return settings.data?.board_layout ?? DEFAULT_LAYOUT;
}
