import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { ApiError } from '../../api/client';
import { codeMessage } from '../../api/errors';
import { QueryView } from '../../components/QueryView';
import { t } from '../../i18n';
import { tablesPath } from './schema';

interface ExplorerQueryViewProps<T> {
  query: UseQueryResult<T>;
  projectId: number;
  empty?: { when: (data: T) => boolean; message: string };
  loading?: ReactNode;
  children: (data: T) => ReactNode;
}

function Forbidden() {
  return (
    <div role="alert" className="flex flex-col gap-1 py-4">
      <h2 className="font-semibold">{t('explorer.forbidden_title')}</h2>
      <p className="text-text-muted">{t('explorer.forbidden')}</p>
    </div>
  );
}

/** A table that is not in the schema, with the way back to the tables that are. */
export function UnknownTable({ projectId }: { projectId: number }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 py-4">
      <span className="text-negative">{codeMessage('explorer_unknown_table')}</span>
      <Link to={tablesPath(projectId)} className="text-accent underline">
        {t('explorer.all_tables')}
      </Link>
    </div>
  );
}

/**
 * `QueryView`, except for the two failures a retry cannot fix: no right to
 * browse, and a table that does not exist.
 */
export function ExplorerQueryView<T>({ query, projectId, ...rest }: ExplorerQueryViewProps<T>) {
  if (query.isError && query.error instanceof ApiError) {
    if (query.error.status === 403) {
      return <Forbidden />;
    }
    if (query.error.code === 'explorer_unknown_table') {
      return <UnknownTable projectId={projectId} />;
    }
  }
  return <QueryView query={query} {...rest} />;
}
