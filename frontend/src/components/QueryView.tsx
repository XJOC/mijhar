import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { EmptyState } from './EmptyState';
import { ErrorState } from './ErrorState';
import { FailedBox } from './FailedBox';
import { Skeleton } from './Skeleton';

interface QueryViewProps<T> {
  query: UseQueryResult<T>;
  /** Left out for data that cannot be empty, such as the current user. */
  empty?: { when: (data: T) => boolean; message: string };
  /** Placeholder sized like the real content; a generic skeleton otherwise. */
  loading?: ReactNode;
  /** What could not be read, on a page whose content is one sheet: the failure then stands on that sheet, under these words. */
  failed?: string;
  children: (data: T) => ReactNode;
}

/** Picks between the four states every screen must handle, so screens do not repeat the branching. */
export function QueryView<T>({ query, empty, loading, failed, children }: QueryViewProps<T>) {
  if (query.isPending) {
    return loading ?? <Skeleton />;
  }
  if (query.isError) {
    const retry = () => void query.refetch();
    return failed === undefined ? <ErrorState error={query.error} onRetry={retry} /> : <FailedBox title={failed} error={query.error} onRetry={retry} />;
  }
  if (empty !== undefined && empty.when(query.data)) {
    return <EmptyState message={empty.message} />;
  }
  return children(query.data);
}
