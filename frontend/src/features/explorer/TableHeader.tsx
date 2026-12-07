import type { ReactNode } from 'react';
import { Link } from 'react-router';

import type { SchemaTable } from '../../api/types';
import { t } from '../../i18n';
import { ApproxRows } from './ApproxRows';
import { tablesPath } from './schema';

interface TableHeaderProps {
  projectId: number;
  table: SchemaTable;
  /** Buttons placed after the title, such as back and export. */
  children?: ReactNode;
}

export function TableHeader({ projectId, table, children }: TableHeaderProps) {
  return (
    <header className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <h1 className="break-all text-2xl font-semibold">{table.name}</h1>
      {table.approx_rows !== null && (
        <span className="text-sm text-text-muted">
          {t('explorer.approx_before')} <ApproxRows rows={table.approx_rows} /> {t('explorer.approx_after')}
        </span>
      )}
      <Link to={tablesPath(projectId)} className="text-sm text-accent underline">
        {t('explorer.all_tables')}
      </Link>
      {children}
    </header>
  );
}
