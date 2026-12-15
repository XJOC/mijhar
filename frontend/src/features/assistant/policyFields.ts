import type { SchemaColumn, SchemaTable } from '../../api/types';
import { columnKind } from '../builder/columnKind';
import { metric, validName, type Mapping, type Operation } from './api';

export const MAX_FIELDS = 24;

// Never suggest grouping by the distinct values of an unknown or identifying column.
export function suggestedOperation(table: SchemaTable, column: SchemaColumn): Operation {
  if (column.primary_key || /(^|_)id$/i.test(column.name) || table.relations.some(r => r.column === column.name)) return 'count';
  const type = column.type.trim().toLowerCase();
  const kind = columnKind(type);
  if (kind === 'date' || type === 'timestamp with time zone' || type === 'timestamp without time zone') return 'month';
  return kind === 'number' || type === 'double precision' ? 'sum' : 'count';
}

// The server limits physical identifiers in bytes, unlike the user-facing labels.
export function validIdentifier(name: string) {
  return name.trim() === name && /^[\p{Alphabetic}\p{N}_ ]+$/u.test(name) && new TextEncoder().encode(name).length <= 63;
}

export function columnIssue(table: SchemaTable, column: string) {
  if (!table.columns.some(c => c.name === column)) return 'assistant.missing_column';
  return validIdentifier(column) ? undefined : 'assistant.identifier';
}

export function labelIssue(fields: Mapping[], label: string) {
  if (!label) return undefined;
  if (!validName(label)) return 'assistant.invalid';
  if (fields.filter(f => f.label.toLowerCase() === label.toLowerCase()).length > 1) return 'assistant.duplicate';
  return undefined;
}

export function canShare(table: SchemaTable, fields: Mapping[]) {
  return validIdentifier(table.name) && fields.length <= MAX_FIELDS && fields.some(metric) && fields.every(f =>
    f.label !== '' && !labelIssue(fields, f.label) && !columnIssue(table, f.column));
}
