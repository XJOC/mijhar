import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { EmptyState } from './EmptyState';
import { ErrorState } from './ErrorState';
import { Skeleton } from './Skeleton';

interface QueryViewProps<T> {
  query: UseQueryResult<T>;
  /** Left out for data that cannot be empty, such as the current user. */
  empty?: { when: (data: T) => boolean; message: string };
  /** Placeholder sized like the real content; a generic skeleton otherwise. */
  loading?: ReactNode;
  children: (data: T) => ReactNode;
}

/** Picks between the four states every screen must handle, so screens do not repeat the branching. */
export function QueryView<T>({ query, empty, loading, children }: QueryViewProps<T>) {
  if (query.isPending) {
    return loading ?? <Skeleton />;
  }
  if (query.isError) {
    return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  }
  if (empty !== undefined && empty.when(query.data)) {
    return <EmptyState message={empty.message} />;
  }
  return children(query.data);
}
