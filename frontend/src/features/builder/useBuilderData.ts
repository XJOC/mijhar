import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { fetchLabels } from '../../api/builder';
import { apiGet } from '../../api/client';
import type { Schema } from '../../api/types';
import { schemaQueryKey } from '../explorer/schema';
import { buildLabelIndex, type LabelIndex } from './labels';

const FIVE_MINUTES_MS = 5 * 60 * 1000;

/** The schema the builder reads: the entry the editor's completion shares, kept for five minutes (PROJECT_PLAN section 8). */
export function useBuilderSchema(projectId: number, enabled: boolean) {
  return useQuery({
    queryKey: schemaQueryKey(projectId),
    queryFn: ({ signal }) => apiGet<Schema>(`/projects/${String(projectId)}/schema`, signal),
    staleTime: FIVE_MINUTES_MS,
    enabled,
  });
}

/**
 * The names the admin wrote. They only decorate, so a failure to read them never stops the builder; `settled` says
 * the wait for them is over either way.
 */
export function useLabelIndex(projectId: number, schema: Schema | undefined, enabled: boolean): { index: LabelIndex; settled: boolean } {
  const labels = useQuery({
    queryKey: ['projects', projectId, 'labels'],
    queryFn: ({ signal }) => fetchLabels(projectId, signal),
    staleTime: FIVE_MINUTES_MS,
    enabled,
  });
  const index = useMemo(() => (schema === undefined ? new Map() : buildLabelIndex(labels.data, schema)), [labels.data, schema]);
  return { index, settled: schema !== undefined && !labels.isPending };
}
