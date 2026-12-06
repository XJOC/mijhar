import { useQuery } from '@tanstack/react-query';

import { apiGet } from '../api/client';
import type { HealthResponse } from '../api/types';
import { t } from '../i18n';

export function ServerStatus() {
  const health = useQuery({
    queryKey: ['health'],
    queryFn: ({ signal }) => apiGet<HealthResponse>('/health', signal),
  });

  if (health.isPending) {
    return (
      <div
        role="status"
        aria-label={t('server.checking')}
        className="h-5 w-40 animate-pulse rounded bg-border"
      />
    );
  }

  if (health.isError) {
    return (
      <div role="alert" className="flex items-center gap-3">
        <span className="text-negative">{t('server.unreachable')}</span>
        <button
          type="button"
          onClick={() => void health.refetch()}
          className="rounded border border-border bg-surface-raised px-3 py-1 text-sm"
        >
          {t('action.retry')}
        </button>
      </div>
    );
  }

  return <p className="text-positive">{t('server.ok')}</p>;
}
