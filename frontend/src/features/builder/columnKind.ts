export type ColumnKind = 'number' | 'text' | 'date' | 'other';

const NUMBERS = ['tinyint', 'smallint', 'mediumint', 'int', 'integer', 'bigint', 'decimal', 'numeric', 'float', 'double', 'real', 'year'];
const TEXTS = ['char', 'varchar', 'tinytext', 'text', 'mediumtext', 'longtext', 'enum', 'set'];
const DATES = ['date', 'datetime', 'timestamp'];

/**
 * The kind a column's type name belongs to, which decides the operations a condition offers.
 * `bit`, `time`, `json`, binary and spatial types are `other`: no operation fits them honestly.
 */
export function columnKind(typeName: string): ColumnKind {
  const name = typeName.trim().toLowerCase();
  if (NUMBERS.includes(name)) {
    return 'number';
  }
  if (TEXTS.includes(name)) {
    return 'text';
  }
  return DATES.includes(name) ? 'date' : 'other';
}

/** The end an order by such a column starts from: the largest, the newest, and names from their first letter. */
export function firstDir(kind: ColumnKind): 'asc' | 'desc' {
  return kind === 'text' ? 'asc' : 'desc';
}

/** `DECIMAL` columns hold amounts of money in this product; floats do not. */
export function isDecimal(typeName: string): boolean {
  const name = typeName.trim().toLowerCase();
  return name === 'decimal' || name === 'numeric';
}
