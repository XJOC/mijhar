import type { SchemaColumn, SchemaTable } from '../../api/types';
import { columnKind } from '../builder/columnKind';
import { metric, validName, type Mapping, type Operation } from './api';

export const MAX_FIELDS = 24;

// Never suggest grouping by the distinct values of an unknown or identifying column.
export function suggestedOperation(table: SchemaTable, column: SchemaColumn): Operation {
  const kind = columnKind(column.type);
  if (column.primary_key || /(^|_)id$/i.test(column.name) || table.relations.some(r => r.column === column.name)) return 'count';
  if (kind === 'date') return 'month';
  return kind === 'number' ? 'sum' : 'count';
}

export function labelIssue(fields: Mapping[], label: string) {
  if (!label) return undefined;
  if (!validName(label)) return 'assistant.invalid';
  if (fields.filter(f => f.label.toLowerCase() === label.toLowerCase()).length > 1) return 'assistant.duplicate';
  return undefined;
}

export function canShare(table: SchemaTable, fields: Mapping[]) {
  return fields.length <= MAX_FIELDS && fields.some(metric) && fields.every(f =>
    f.label !== '' && !labelIssue(fields, f.label) && table.columns.some(c => c.name === f.column));
}
