import { useRef, useState } from 'react';

import type { SchemaColumn, SchemaTable } from '../../api/types';
import { Button, IconButton } from '../../components/Button';
import { Field, inputClass } from '../../components/form';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { OptionRow, SearchField } from '../builder/Options';
import { metric, operations, type Mapping, type Operation } from './api';
import { labelIssue, MAX_FIELDS, suggestedOperation } from './policyFields';

interface FieldProps {
  table: SchemaTable;
  fields: Mapping[];
  onChange: (fields: Mapping[]) => void;
}

function ColumnChoices({ table, add }: { table: SchemaTable; add: (column: SchemaColumn) => void }) {
  const [text, setText] = useState('');
  const query = text.trim().toLowerCase();
  const columns = table.columns.filter(c => c.name.toLowerCase().includes(query));
  return (
    <div role="group" aria-label={t('assistant.column')} className="min-w-0 overflow-hidden rounded-md border border-seam">
      {table.columns.length > 4 && (
        <div className="pt-2" onKeyDown={e => { if (e.key === 'Enter') e.preventDefault(); }}>
          <SearchField label={t('builder.search_column')} value={text} onChange={setText} />
        </div>
      )}
      <div className="max-h-32 overflow-y-auto overscroll-contain">
        {columns.length === 0 && <p className="p-3 text-label text-muted">{t('builder.no_matches')}</p>}
        {columns.map(c => (
          <OptionRow key={c.name} onPick={() => add(c)}>
            <Icon name="plus" className="shrink-0 text-accent" size={16} />
            <bdi className="min-w-0 flex-1 truncate font-mono text-mono-small rtl:text-end" title={c.name}>{c.name}</bdi>
            <span dir="ltr" className="text-muted">{c.type}</span>
            <span className="max-w-1/2 text-ink-2">{t(`assistant.${suggestedOperation(table, c)}`)}</span>
          </OptionRow>
        ))}
      </div>
    </div>
  );
}

export function Fields({ table, fields, onChange }: FieldProps) {
  const lastName = useRef<HTMLInputElement>(null);
  const [choosing, setChoosing] = useState(false);
  function add(column: SchemaColumn) {
    if (fields.length >= MAX_FIELDS) return;
    setChoosing(false);
    onChange([...fields, { column: column.name, operation: suggestedOperation(table, column), label: '' }]);
    requestAnimationFrame(() => {
      lastName.current?.focus({ preventScroll: true });
      lastName.current?.scrollIntoView({ block: 'nearest' });
    });
  }
  function edit(index: number, update: Partial<Mapping>) {
    onChange(fields.map((f, i) => i === index ? { ...f, ...update } : f));
  }
  return (
    <>
      <p className="text-label text-ink-2">{t('assistant.fields_hint')}</p>
      {fields.map((field, i) => (
        <div key={i} className="min-w-0">
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-1.5 [&>div]:min-w-0">
            <label className="grid min-w-0 gap-1">
              <bdi className="truncate font-mono text-mono-small rtl:text-end" title={field.column}>{field.column}</bdi>
              <select aria-label={`${t('assistant.operation')} · ${field.column}`} value={field.operation} className={inputClass}
                onChange={e => edit(i, { operation: e.target.value as Operation })}>
                {operations.map(op => <option key={op} value={op}>{t(`assistant.${op}`)}</option>)}
              </select>
            </label>
            <Field label={t('assistant.label')} error={labelIssue(fields, field.label)}>
              {props => <input {...props} ref={i === fields.length - 1 ? lastName : undefined}
                aria-label={`${t('assistant.label')} · ${field.column}`} dir="auto" maxLength={48} className={inputClass}
                value={field.label} onChange={e => edit(i, { label: e.target.value })} />}
            </Field>
            <IconButton label={`${t('builder.remove')} · ${field.column} · ${i + 1}`}
              onClick={() => onChange(fields.filter((_, j) => j !== i))}>
              <Icon name="close" size={16} />
            </IconButton>
          </div>
          {!table.columns.some(c => c.name === field.column) && <p className="text-label text-down">{t('assistant.missing_column')}</p>}
        </div>
      ))}
      {fields.length > 0 && <div className="flex min-w-0 items-center justify-between gap-2">
        {fields.length < MAX_FIELDS &&
          <Button aria-expanded={choosing} className="min-h-11 min-w-0" onClick={() => setChoosing(!choosing)}>
            <Icon name={choosing ? 'close' : 'plus'} size={16} />
            <span className="whitespace-normal">{t('assistant.add')}</span>
          </Button>}
        <span dir="ltr" className="ms-auto shrink-0 font-mono text-mono-small text-muted">{fields.length} / {MAX_FIELDS}</span>
      </div>}
      {(fields.length === 0 || choosing) && fields.length < MAX_FIELDS && <ColumnChoices table={table} add={add} />}
      {fields.length > 0 && !fields.some(metric) && <p role="status" className="text-label text-warn">{t('assistant.metric_needed')}</p>}
    </>
  );
}
