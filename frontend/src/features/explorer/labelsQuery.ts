import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { fetchLabels } from '../../api/builder';
import type { Schema } from '../../api/types';
import { buildLabelIndex, type LabelIndex } from '../builder/labels';

const FIVE_MINUTES_MS = 5 * 60 * 1000;

/** One cached set of names per project; the explorer and the builder read the same entry, and saving invalidates it. */
export function labelsQueryKey(projectId: number) {
  return ['projects', projectId, 'labels'] as const;
}

export const LABELS_STALE_TIME_MS = FIVE_MINUTES_MS;

export function useLabels(projectId: number, enabled = true) {
  return useQuery({
    queryKey: labelsQueryKey(projectId),
    queryFn: ({ signal }) => fetchLabels(projectId, signal),
    staleTime: LABELS_STALE_TIME_MS,
    enabled,
  });
}

const NO_NAMES: LabelIndex = new Map();

/**
 * The names for the schema's tables and columns. Names are a convenience, so
 * while they load, and when their request fails, the page shows the original
 * names and stays usable.
 */
export function useLabelIndex(projectId: number, schema: Schema | undefined, enabled = true): LabelIndex {
  const labels = useLabels(projectId, enabled);
  return useMemo(
    () => (schema === undefined ? NO_NAMES : buildLabelIndex(labels.data, schema)),
    [labels.data, schema],
  );
}
