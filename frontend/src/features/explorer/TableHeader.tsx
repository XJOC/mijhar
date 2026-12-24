import type { ReactNode } from 'react';
import { Link } from 'react-router';

import type { SchemaTable } from '../../api/types';
import { plural, t } from '../../i18n';
import { displayName, tableLabel, type LabelIndex } from '../builder/labels';
import { formatNumber } from '../dashboards/charts/format';
import { NamePair } from './NamePair';
import { tablesPath } from './schema';

interface TableHeaderProps {
  projectId: number;
  table: SchemaTable;
  labels: LabelIndex;
  /** Actions placed at the end of the title's row, such as back and export. */
  children?: ReactNode;
}

export function TableHeader({ projectId, table, labels, children }: TableHeaderProps) {
  return (
    <header className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <h1 className="break-all text-headline font-semibold">
        <NamePair name={displayName(tableLabel(labels, table.name), table.name)} />
      </h1>
      {table.approx_rows !== null && (
        <span className="text-label text-muted">
          {plural('explorer.rows_about', table.approx_rows, formatNumber(table.approx_rows))}
        </span>
      )}
      <Link to={tablesPath(projectId)} className="text-control text-accent-text max-phone:inline-flex max-phone:min-h-11 max-phone:items-center">
        {t('explorer.all_tables')}
      </Link>
      {/* On phones the actions share a row of their own; why an export failed takes the next. */}
      <div className="ms-auto flex flex-wrap items-center justify-end gap-0.5 max-phone:w-full max-phone:items-stretch max-phone:[&_a]:flex-1 max-phone:[&_button]:flex-1 max-phone:[&>p]:w-full">
        {children}
      </div>
    </header>
  );
}
