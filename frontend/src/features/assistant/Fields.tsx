import { useRef, useState, type ComponentProps } from 'react';

import type { SchemaColumn, SchemaTable } from '../../api/types';
import { Button, IconButton } from '../../components/Button';
import { Field, inputClass } from '../../components/form';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { OptionRow, SearchField } from '../builder/Options';
import { metric, operations, type Mapping, type Operation } from './api';
import { columnIssue, labelIssue, MAX_FIELDS, suggestedOperation, validIdentifier } from './policyFields';

interface FieldProps {
  table: SchemaTable;
  fields: Mapping[];
  onChange: (fields: Mapping[]) => void;
}

// A clipped operation or destination makes it impossible to review the choice on a phone.
export function PolicySelect({ display, ...props }: ComponentProps<'select'> & { display: string }) {
  return (
    <span className="relative flex min-h-field min-w-0 items-center gap-1 rounded-md border border-seam bg-panel px-2 py-1 text-control focus-within:border-accent focus-within:outline-2 focus-within:outline-accent max-phone:min-h-11">
      <span aria-hidden="true" className="min-w-0 flex-1 wrap-anywhere">{display}</span>
      <Icon name="chevronDown" size={16} className="shrink-0 text-ink-2" />
      <select {...props} className="absolute inset-0 h-full w-full cursor-pointer bg-panel text-ink opacity-0" />
    </span>
  );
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
            <bdi className="min-w-0 flex-1 font-mono text-mono-small wrap-anywhere rtl:text-end">{c.name}</bdi>
            <span dir="ltr" className="max-w-1/4 wrap-anywhere text-muted">{c.type}</span>
            <span className="max-w-2/5 wrap-anywhere text-ink-2">{t(`assistant.${suggestedOperation(table, c)}`)}</span>
          </OptionRow>
        ))}
      </div>
    </div>
  );
}

export function Fields({ table, fields, onChange }: FieldProps) {
  const lastName = useRef<HTMLInputElement>(null);
  const [choosing, setChoosing] = useState(false);
  if (!validIdentifier(table.name)) return <p role="alert" className="text-label text-down">{t('assistant.identifier')}</p>;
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
      {fields.map((field, i) => {
        const issue = columnIssue(table, field.column);
        return (
          <div key={i} className="min-w-0">
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-x-1.5 [&>div]:row-span-3 [&>div]:grid [&>div]:min-w-0 [&>div]:grid-rows-subgrid [&_label]:self-end">
              <label className="row-span-2 grid min-w-0 grid-rows-subgrid gap-1">
                <bdi className="self-end font-mono text-mono-small wrap-anywhere rtl:text-end">{field.column}</bdi>
                <PolicySelect aria-label={`${t('assistant.operation')} · ${field.column}`} value={field.operation} display={t(`assistant.${field.operation}`)}
                  onChange={e => edit(i, { operation: e.target.value as Operation })}>
                  {operations.map(op => <option key={op} value={op}>{t(`assistant.${op}`)}</option>)}
                </PolicySelect>
              </label>
              <Field label={t('assistant.label')} error={labelIssue(fields, field.label)}>
                {props => <input {...props} ref={i === fields.length - 1 ? lastName : undefined}
                  aria-label={`${t('assistant.label')} · ${field.column}`} dir="auto" maxLength={48} className={`${inputClass} min-w-0 self-center max-phone:min-h-11`}
                  value={field.label} onChange={e => edit(i, { label: e.target.value })} />}
              </Field>
              <IconButton className="col-start-3 row-start-2 self-center max-phone:size-10" label={`${t('builder.remove')} · ${field.column} · ${i + 1}`}
                onClick={() => onChange(fields.filter((_, j) => j !== i))}>
                <Icon name="close" size={16} />
              </IconButton>
            </div>
            {issue && <p role="alert" className="text-label text-down">{t(issue)}</p>}
          </div>
        );
      })}
      {fields.length > 0 && <div className="flex min-w-0 items-center justify-between gap-2">
        {fields.length < MAX_FIELDS &&
          <Button aria-expanded={choosing} className="min-h-11 min-w-0" onClick={() => setChoosing(!choosing)}>
            <Icon name={choosing ? 'close' : 'plus'} size={16} />
            <span className="whitespace-normal">{t('assistant.add')}</span>
          </Button>}
        <span dir="ltr" className="ms-auto shrink-0 font-figure text-figure-small text-muted">{fields.length} / {MAX_FIELDS}</span>
      </div>}
      {(fields.length === 0 || choosing) && fields.length < MAX_FIELDS && <ColumnChoices table={table} add={add} />}
      {fields.length > 0 && !fields.some(metric) && <p role="status" className="text-label text-warn">{t('assistant.metric_needed')}</p>}
    </>
  );
}
