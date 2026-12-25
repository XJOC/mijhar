import { useMemo } from 'react';

import { columnLabel, tableLabel, type LabelIndex } from '../../builder/labels';
import { useLabels } from '../../explorer/labelsQuery';
import type { TableInput } from './api';

/**
 * The names an admin wrote for this database's tables and columns. A permission is kept by the original name, so that one
 * is always shown too where columns are picked, and it stands alone until the names are read or when they cannot be.
 */
export function useNames(projectId: number): LabelIndex {
  const { data } = useLabels(projectId);
  return useMemo(
    () => new Map((data?.tables ?? []).map(({ name, label, columns }) => [name, { label, columns: new Map(columns.map((column) => [column.name, column.label])) }])),
    [data],
  );
}

/** A table's columns as a person reads them. */
export function columnNames(names: LabelIndex, table: TableInput): string[] {
  return table.columns.map((column) => columnLabel(names, table.name, column) ?? column);
}

export function tableName(names: LabelIndex, table: string): string {
  return tableLabel(names, table) ?? table;
}
