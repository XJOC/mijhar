import { useQuery } from '@tanstack/react-query';

import { apiGet } from '../../api/client';
import type { Settings } from '../../api/navigation';
import type { Layout } from '../../api/types';

export const SETTINGS_KEY = ['settings'] as const;

/** Joined until the settings arrive, which is DESIGN.md's default and the stored one on a new install. */
const DEFAULT_LAYOUT: Layout = 'seamed';

/** GET /settings, once per session: the sign-in keeps it until a save replaces it. */
export function useSettings() {
  return useQuery({
    queryKey: SETTINGS_KEY,
    queryFn: ({ signal }) => apiGet<Settings>('/settings', signal),
    staleTime: Infinity,
  });
}

/** The organization's card shape; every board draws its cards with it. */
export function useBoardLayout(): Layout {
  const settings = useSettings();
  return settings.data?.board_layout ?? DEFAULT_LAYOUT;
}
