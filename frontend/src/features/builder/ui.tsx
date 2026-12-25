import type { ReactNode } from 'react';

import type { ColumnRef } from '../../api/builder';
import type { Schema } from '../../api/types';
import { Icon } from '../../components/icons';
import { t, type MessageKey } from '../../i18n';
import { useBuilderEnv } from './BuilderContext';
import { BuilderIcon, type BuilderIconName } from './builderIcons';
import { isKey } from './columnActions';
import type { ColumnInfo, TypeWord } from './columnInfo';
import { isDecimal } from './columnKind';
import { columnLabel, displayName, tableLabel, type DisplayName } from './labels';
import { isComputedRef } from './refs';

/** A raw table or column name: JetBrains Mono, left to right and isolated inside Arabic text. */
export function Id({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <bdi dir="ltr" className={`font-mono text-mono-small wrap-anywhere ${className}`}>
      {children}
    </bdi>
  );
}

/** The admin's name, with the original for a pointer that rests on it, or the original alone. */
export function NameView({ name, struck = false }: { name: DisplayName; struck?: boolean }) {
  const strike = struck ? 'text-down line-through decoration-1' : '';
  if (name.original === null) {
    return <Id className={strike}>{name.text}</Id>;
  }
  return <span title={name.original} className={`wrap-anywhere ${strike}`}>{name.text}</span>;
}

export function TableName({ table, struck = false }: { table: string; struck?: boolean }) {
  const { labels } = useBuilderEnv();
  return <NameView name={displayName(tableLabel(labels, table), table)} struck={struck} />;
}

/**
 * The name of a column of a table, with the admin's name for it when there is one. `qualified` writes the
 * original with its table ("customers.city"), as a column of a joined table is named.
 */
export function TableColumnName({ table, name, struck = false, qualified = false }: { table: string; name: string; struck?: boolean; qualified?: boolean }) {
  const { labels } = useBuilderEnv();
  return <NameView name={displayName(columnLabel(labels, table, name), qualified ? `${table}.${name}` : name)} struck={struck} />;
}

/**
 * A column of the question as a pill words it: a column of the base table by its name, a column of a joined
 * table with its table before it ("customers.city"), a computed column by its name.
 */
export function RefName({ column, struck = false }: { column: ColumnRef; struck?: boolean }) {
  const { def } = useBuilderEnv();
  if (isComputedRef(column)) {
    return <Id className={struck ? 'text-down line-through decoration-1' : ''}>{column.computed}</Id>;
  }
  if (column.table === def.table) {
    return <TableColumnName table={column.table} name={column.name} struck={struck} />;
  }
  return <TableColumnName table={column.table} name={column.name} struck={struck} qualified />;
}

const TYPE_WORD: Record<TypeWord, MessageKey> = {
  text: 'builder.type.text',
  number: 'builder.type.number',
  date: 'builder.type.date',
  json: 'builder.type.json',
  other: 'builder.type.other',
};

export function typeWord(info: ColumnInfo): string {
  return info.computed ? t('builder.type.computed') : t(TYPE_WORD[info.word]);
}

/** What a column holds, as a person reads it: a key, an amount and one of a few names each have a mark of their own. */
function columnMark(schema: Schema, ref: ColumnRef, info: ColumnInfo): BuilderIconName {
  if (info.computed || isComputedRef(ref)) return 'computed';
  if (isKey(schema, ref)) return 'key';
  const type = schema.tables.find((table) => table.name === ref.table)?.columns.find((column) => column.name === ref.name)?.type ?? '';
  if (isDecimal(type)) return 'money';
  return ['enum', 'set'].includes(type.trim().toLowerCase()) ? 'tag' : info.word;
}

export function ColumnIcon({ column, info, className = 'text-muted' }: { column: ColumnRef; info: ColumnInfo; className?: string }) {
  const { schema } = useBuilderEnv();
  return <BuilderIcon name={columnMark(schema, column, info)} size={18} className={className} />;
}

/** What the question already has, in a list that offers it: picking it again opens its editor. */
export function UsedMark() {
  return (
    <>
      <Icon name="check" size={16} className="shrink-0 text-accent-text" />
      <span className="sr-only">{t('shelf.used')}</span>
    </>
  );
}

/** A 13px explanation under a step, the size of every explanation in the builder. */
export function Hint({ children }: { children: ReactNode }) {
  return <p className="text-label text-muted text-pretty">{children}</p>;
}

/** A step's own error in the coral colour, with its warning mark. */
export function StepError({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="flex items-start gap-1.5 text-label text-down text-pretty">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="mt-1 shrink-0">
        <path d="M12 4l9 16H3zM12 10v4M12 17h.01" />
      </svg>
      <span>{children}</span>
    </p>
  );
}

/** Text with `{name}` slots filled by elements, so a sentence stays one translatable string. */
export function Sentence({ text, slots }: { text: string; slots: Record<string, ReactNode> }) {
  const parts = text.split(/(\{[a-z_]+\})/);
  return (
    <>
      {parts.map((part, index) => {
        const slot = /^\{([a-z_]+)\}$/.exec(part)?.[1];
        // The text is split at the same places on every render, so the position is a stable key.
        return <span key={index}>{slot === undefined ? part : (slots[slot] ?? part)}</span>;
      })}
    </>
  );
}
