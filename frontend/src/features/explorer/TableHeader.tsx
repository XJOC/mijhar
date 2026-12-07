import type { ReactNode } from 'react';
import { Link } from 'react-router';

import type { SchemaTable } from '../../api/types';
import { plural, t } from '../../i18n';
import { formatNumber } from '../dashboards/charts/format';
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
      <h1 className="break-all text-headline font-semibold">{table.name}</h1>
      {table.approx_rows !== null && (
        <span className="text-control text-muted">
          {plural('explorer.rows_about', table.approx_rows, formatNumber(table.approx_rows))}
        </span>
      )}
      <Link to={tablesPath(projectId)} className="text-control text-accent-text underline">
        {t('explorer.all_tables')}
      </Link>
      {children}
    </header>
  );
}
