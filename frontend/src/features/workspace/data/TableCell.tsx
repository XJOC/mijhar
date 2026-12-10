import { Link } from 'react-router';

import type { SchemaTable } from '../../../api/types';
import { plural, t } from '../../../i18n';
import { displayName, tableLabel, type LabelIndex } from '../../builder/labels';
import { formatNumber } from '../../dashboards/charts/format';
import { NamePair } from '../../explorer/NamePair';
import { ruleLength } from './dataModel';

interface TableCellProps {
  projectId: number;
  table: SchemaTable;
  labels: LabelIndex;
  /** The most rows any table of this database has, which the rule is measured against. */
  most: number;
  /** The grid's cell, in the organization's card shape. */
  className: string;
}

/**
 * A table of the database page: its name, the rows it holds about, and a 2px
 * rule of that count on a log scale, so small and large tables read apart.
 * No icon: every cell is a table. The name's link stretches over the cell.
 */
export function TableCell({ projectId, table, labels, most, className }: TableCellProps) {
  const rows = table.approx_rows;
  return (
    <li className={`${className} flex min-h-24 flex-col gap-1.5 p-3.5`}>
      <Link
        to={`/data/${String(projectId)}/${encodeURIComponent(table.name)}`}
        className="break-all text-control text-ink no-underline after:absolute after:inset-0 after:content-['']"
      >
        <NamePair name={displayName(tableLabel(labels, table.name), table.name)} monoAlone />
      </Link>
      <span className="text-label text-muted">
        {rows === null ? t('explorer.rows_unknown') : plural('explorer.rows_about', rows, formatNumber(rows))}
      </span>
      <span aria-hidden="true" className="mt-auto block h-0.5 w-full">
        <span className="block h-full rounded-hair bg-muted" style={{ inlineSize: `${String(Math.round(ruleLength(rows, most) * 100))}%` }} />
      </span>
    </li>
  );
}
