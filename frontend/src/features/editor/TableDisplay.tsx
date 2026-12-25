import { useState, type ReactNode } from 'react';

import type { QueryResult, TableColumn } from '../../api/types';
import { Button } from '../../components/Button';
import { TableEditing, type ResizeColumn } from '../../components/ColumnResize';
import { inputClass } from '../../components/form';
import { Icon } from '../../components/icons';
import { FLOATING } from '../../components/menu';
import { LINE_ACTION } from '../dashboards/cardTools';
import { isIdColumn } from '../dashboards/charts/format';
import { t } from '../../i18n';
import { NameSelect } from '../builder/Options';
import { Panel, PanelBody } from '../builder/Panel';
import type { DeskControls } from '../builder/DeskLayout';
import { cellChoices, rowColumn, textColumn } from './drillQuestion';
import type { StandingAnswer } from './standingAnswer';
import type { CardDraft } from './useCardDraft';

export function availableColumns(result: QueryResult, saved: TableColumn[]) {
  const names = new Set(result.columns);
  const kept = saved.filter((item) => names.delete(item.name));
  const all: TableColumn[] = [...kept, ...Array.from(names, (name) => ({ name, hidden: false }))];
  return all.every((c) => c.hidden) ? all.map((c) => ({ ...c, hidden: false })) : all;
}

export function valueOptions(result: QueryResult, item: TableColumn) {
  const index = result.columns.indexOf(item.name);
  const values = new Set(Object.keys(item.values ?? {}));
  for (const row of result.rows.slice(0, 200)) {
    const value = row[index];
    if (value != null && String(value).length <= 500 && values.size < 30) values.add(String(value));
  }
  return [...values];
}

interface EditProps {
  item: TableColumn;
  result: QueryResult;
  columns: TableColumn[];
  apply: (columns: TableColumn[]) => void;
  close: () => void;
}

function ValueLabels({ result, item, change }: { result: QueryResult; item: TableColumn; change: (item: TableColumn) => void }) {
  const options = valueOptions(result, item);
  if (!options.length || isIdColumn(item.name)) return null;
  const setValue = (raw: string, text: string) => {
    const map = new Map(Object.entries(item.values ?? {}));
    if (text.trim()) map.set(raw, text);
    else map.delete(raw);
    change({ ...item, values: Object.fromEntries(map) });
  };
  return (
    <fieldset className="max-h-48 overflow-auto">
      <legend className="mb-2 font-medium">{t('builder.column_values')}</legend>
      {options.map((raw) => (
        <label key={raw} className="mb-1 grid grid-cols-2 items-center gap-2">
          <bdi className="truncate font-mono text-mono-small" title={raw}>{raw || '""'}</bdi>
          <input className={inputClass} dir="auto" maxLength={80} placeholder={raw}
            value={item.values && Object.hasOwn(item.values, raw) ? item.values[raw] : ''}
            onChange={(event) => setValue(raw, event.target.value)} />
        </label>
      ))}
    </fieldset>
  );
}

function ColumnEditor({ item, result, columns, apply, close }: EditProps) {
  const index = columns.indexOf(item);
  const update = (next: TableColumn) => apply(columns.map((c) => c === item ? next : c));
  const move = (offset: number) => {
    const next = columns.slice();
    next.splice(index, 1);
    next.splice(index + offset, 0, item);
    apply(next);
  };
  const automatic = { ...item };
  delete automatic.width;
  return (
    <section className="flex flex-col gap-2 rounded-md border border-seam bg-panel p-3 text-label" aria-label={t('builder.column_edit')}>
      <label className="flex flex-col gap-1">{t('builder.column_name')}
        <input dir="auto" className={inputClass} placeholder={item.name} maxLength={80} value={item.label ?? ''}
          onChange={(event) => {
            const next: TableColumn = { ...item, label: event.target.value };
            if (!event.target.value.trim()) delete next.label;
            update(next);
          }} />
      </label>
      <ValueLabels result={result} item={item} change={update} />
      <label className="flex items-center justify-between gap-3">{t('builder.column_width')}
        <input className="min-w-0 flex-1 accent-accent" type="range" min={64} max={420}
          value={item.width ?? (isIdColumn(item.name) ? 80 : 160)} onChange={(event) => update({ ...item, width: event.target.valueAsNumber })} />
        {item.width}
      </label>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => update(automatic)}>{t('builder.column_auto')}</Button>
        <Button aria-label={t('builder.column_earlier')} disabled={index === 0} onClick={() => move(-1)}><Icon name="arrowUp" /></Button>
        <Button aria-label={t('builder.column_later')} disabled={index === columns.length - 1} onClick={() => move(1)}><Icon name="arrowDown" /></Button>
      </div>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={!item.hidden} disabled={!item.hidden && columns.filter((c) => !c.hidden).length === 1}
          onChange={() => update({ ...item, hidden: !item.hidden })} />
        {t('builder.column_show')}
      </label>
      <p className="text-muted">{t('builder.column_hint')}</p>
      <Button onClick={close}>{t('builder.done')}</Button>
    </section>
  );
}

interface DisplayProps {
  draft: CardDraft;
  /** The rows on show, with the names they are shown by. */
  answer: StandingAnswer;
  /** What a column of plain rows can do, asked at its head; without it a head opens the column's labels. */
  onColumn?: DeskControls['onColumn'];
  children: (controls: ReactNode) => ReactNode;
}

interface PickedCell {
  name: string;
  raw: string;
  title: string;
  anchor: HTMLElement;
  result: QueryResult;
}

function useCellMenu(draft: CardDraft, edit: (name: string) => void) {
  const [picked, pick] = useState<PickedCell | null>(null);
  const { def, schema, runnable, setDef } = draft.builder;
  const result = draft.preview.result;
  const data = schema.data;
  if (!def || !data || !result || !runnable || draft.sqlNewerThanRun || draft.preview.pending) return {};
  const columns = new Map(result.columns.map((name) => [name, textColumn(def, data, name)]));
  const cell = (name: string, raw: string, content: ReactNode) => columns.get(name) ? (
    <button type="button" aria-haspopup="dialog" title={raw} className="max-w-full truncate align-middle hover:text-accent-text hover:underline"
      onClick={(event) => pick({ name, raw, result, title: event.currentTarget.textContent || raw, anchor: event.currentTarget })}>{content}</button>
  ) : content;
  const column = picked?.result === result ? columns.get(picked.name) : null;
  if (!picked || !column) return { cell };
  const { filter, group } = cellChoices(def, column, picked.raw);
  const close = () => pick(null);
  const label = draft.form.visual_config.table_columns?.find((item) => item.name === picked.name)?.label ?? picked.name;
  const panel = <Panel title={<bdi className="truncate">{picked.title}</bdi>} anchor={picked.anchor} onClose={close}>
    <PanelBody>
      <div className="flex flex-col gap-2 px-3">
        <Button data-first disabled={!filter} onClick={() => { if (filter) setDef(filter); close(); }}>{t('builder.drill_condition')}</Button>
        <Button disabled={!group} onClick={() => { if (group) setDef(group); close(); }}>{t('builder.starter_count').replace('{field}', label)}</Button>
        <Button onClick={() => { edit(picked.name); close(); }}>{t('builder.column_edit')}</Button>
      </div>
    </PanelBody>
  </Panel>;
  return { cell, panel };
}

export function TableDisplay({ draft, answer, onColumn, children }: DisplayProps) {
  const [selected, select] = useState<string | null>(null);
  const [original, showOriginal] = useState(false);
  const [limit, setLimit] = useState(false);
  const edit = (name: string | null) => { select(name); showOriginal(false); setLimit(false); };
  const { cell, panel } = useCellMenu(draft, edit);
  const { result } = answer.preview;
  const table = result !== null && result.columns.length > 0 ? result : null;
  const saved = answer.form.visual_config.table_columns ?? [];
  const columns = table === null ? [] : availableColumns(table, saved);
  const item = columns.find((c) => c.name === selected);
  const apply = (next: TableColumn[]) => {
    // Names given to the rows of a question that has moved on are not the new one's.
    if (table === null || answer.form.builder !== draft.form.builder) return;
    const entries = [...next, ...saved.filter((c) => !table.columns.includes(c.name))];
    const exceeded = entries.length > 200 || entries.reduce((n,c) => n + Object.keys(c.values ?? {}).length, 0) > 200 ||
      new TextEncoder().encode(JSON.stringify(entries)).length > 65536;
    setLimit(exceeded);
    if (!exceeded) draft.setForm((form) => ({ ...form, visual_config: { ...form.visual_config, table_columns: entries } }));
  };
  const resize: ResizeColumn = (name, width) => apply(columns.map((column) => {
    if (column.name !== name) return column;
    const next = { ...column };
    if (width === undefined) delete next.width;
    else next.width = width;
    return next;
  }));
  const { def, schema } = draft.builder;
  const press = (name: string, anchor: HTMLElement) => {
    const labels = () => edit(selected === name ? null : name);
    const column = onColumn && def && schema.data ? rowColumn(def, schema.data, name) : null;
    if (onColumn && column) onColumn(column, anchor, labels);
    else labels();
  };
  const header = (name: string, numeric: boolean) => (
    <button type="button" aria-expanded={selected === name} onClick={(event) => press(name, event.currentTarget)}
      // A number column's name stands over its numbers, at the right in both directions.
      className={`group/name flex h-field w-full min-w-0 items-center gap-1 text-start hover:text-accent-text aria-expanded:text-accent-text ${numeric ? 'ltr:flex-row-reverse' : ''}`}>
      <bdi className="truncate">{original ? name : columns.find((c) => c.name === name)?.label ?? name}</bdi>
      {/* With a pointer to hover, the names stand alone until one is reached. */}
      <Icon name="chevronDown" size={16} className="transition-opacity duration-150 group-aria-expanded/name:rotate-180 pointer-fine:opacity-0 pointer-fine:group-hover/name:opacity-100 group-focus-visible/name:opacity-100 group-aria-expanded/name:opacity-100" />
      <span className="sr-only">{t('builder.column_edit')}</span>
    </button>
  );
  const controls = table === null ? null : <div className="-mx-2.75 flex flex-wrap items-center gap-0.5">
    <button type="button" onClick={() => edit(item ? null : columns[0]?.name ?? null)} aria-expanded={!!item} className={`${LINE_ACTION} aria-expanded:bg-nav-on aria-expanded:text-ink`}>{t('builder.column_edit')}</button>
    {saved.length > 0 && <button type="button" aria-pressed={original} className={`${LINE_ACTION} aria-pressed:bg-nav-on aria-pressed:text-ink`} onClick={() => { select(null); showOriginal(!original); }}>{t('builder.column_original')}</button>}
  </div>;
  // One tree with a result and without: another shape would mount the whole preview again, and it would lose
  // its focus, its tab and a waiting retry.
  return <TableEditing.Provider value={table === null ? null : { resize, header, original, cell }}>
    {children(controls)}
    {table !== null && panel}
    {table !== null && limit && <p role="alert" className="px-4 text-down">{t('builder.column_limit')}</p>}
    {table !== null && item && <div className={`fixed end-5 bottom-5 z-30 flex max-h-[80dvh] w-85 flex-col gap-2 overflow-y-auto ${FLOATING} p-2 max-phone:inset-x-0 max-phone:bottom-0 max-phone:w-auto`} onKeyDown={(event) => { if (event.key === 'Escape') edit(null); if (event.key === 'Enter' && event.target instanceof HTMLInputElement) { event.preventDefault(); edit(null); } }}>
      <NameSelect label={t('builder.columns_title')} names={columns.map((c) => c.name)} value={item.name} onChange={edit} />
      <ColumnEditor result={table} columns={columns} item={item} apply={apply} close={() => edit(null)} />
    </div>}
  </TableEditing.Provider>;
}
