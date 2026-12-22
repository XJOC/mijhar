import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { questionListQuery, questionQuery } from '../../api/questions';
import { Button } from '../../components/Button';
import { QueryView } from '../../components/QueryView';
import { Skeleton } from '../../components/Skeleton';
import { savedSource } from './stages';

import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { formatNumber } from '../dashboards/charts/format';
import { useBuilderEnv } from './BuilderContext';
import { NoMatches, OptionRow, SearchField } from './Options';
import { Panel, PanelBody } from './Panel';
import { columnLabel, displayName, tableLabel } from './labels';
import { starters } from './starters';
import { withTable } from './defOps';
import { Hint, NameView } from './ui';

interface TablePanelProps {
  anchor: HTMLElement | null;
  current: string;
  /** The question already has choices, which a different table would start over. */
  hasChoices: boolean;
  onPick: (table: string) => void;
  onClose: () => void;
}

export function TableOptions({ current, hasChoices, onPick }: Pick<TablePanelProps, 'current' | 'hasChoices' | 'onPick'>) {
  const { schema, labels } = useBuilderEnv();
  const [text, setText] = useState('');
  const needle = text.trim().toLocaleLowerCase();
  const shown = schema.tables.filter((table) => {
    const label = tableLabel(labels, table.name) ?? '';
    return needle === '' || `${table.name} ${label}`.toLocaleLowerCase().includes(needle);
  });
  return (
    <>
      <div onKeyDown={(event) => {
        if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
        event.preventDefault();
        if (shown.length === 1 && shown[0]) onPick(shown[0].name);
      }}>
        <SearchField value={text} onChange={setText} label={t('builder.search_table')} />
      </div>
      <div className="max-h-60 overflow-y-auto">
        {hasChoices && <p className="px-3 pb-1 text-label text-muted text-pretty">{t('builder.table_restart')}</p>}
        {shown.length === 0 && <NoMatches />}
        {shown.map((table) => (
          <OptionRow key={table.name} checked={table.name === current} onPick={() => onPick(table.name)}>
            <Icon name="table" size={16} className="text-muted" />
            <span className="min-w-0 flex-1">
              <NameView name={displayName(tableLabel(labels, table.name), table.name)} />
            </span>
            <span dir="ltr" className="font-mono text-mono-small text-muted">
              {table.approx_rows === null ? t('builder.view') : `≈ ${formatNumber(table.approx_rows)}`}
            </span>
          </OptionRow>
        ))}
      </div>
    </>
  );
}

export function TablePanel({ anchor, onClose, ...options }: TablePanelProps) {
  return <Panel title={t('builder.pick_table')} anchor={anchor} onClose={onClose}>
    <PanelBody><TableOptions {...options} /></PanelBody>
  </Panel>;
}

export function TableStart() {
  const { schema, labels, def, onDef } = useBuilderEnv();
  const choices = starters(schema);
  return <section className="mx-auto my-4 w-full max-w-3xl px-4">
    <h2 className="mb-2 font-medium">{t('builder.pick_table')}</h2>
    <div className="rounded-md border border-seam bg-panel py-3">
      <TableOptions current="" hasChoices={false} onPick={(name) => onDef?.(withTable(def, name))} />
    </div>
    <FromQuestion />
    {choices.length > 0 && <>
      <h3 className="mt-4 mb-2 text-control font-medium">{t('builder.starters')}</h3>
      <div className="divide-y divide-seam rounded-md border border-seam bg-panel">
        {choices.map(({ def: next, source, field, sum }) => (
          <button key={JSON.stringify(next)} type="button" onClick={() => onDef?.(next)}
            className="flex min-h-11 w-full flex-wrap items-center gap-x-3 px-3 py-2 text-start text-control hover:bg-panel-2">
            <Icon name={sum ? 'line' : next.joins.length ? 'link' : 'table'} size={16} className="text-accent-text" />
            <span>{t(sum ? 'builder.starter_sum' : 'builder.starter_count').replace('{field}', columnLabel(labels, source, field) ?? field)}</span>
            <span className="ms-auto text-label text-muted">{t('builder.starter_for').replace('{table}', tableLabel(labels, next.table) ?? next.table)}</span>
          </button>
        ))}
      </div>
    </>}
  </section>;
}

function SavedChoice({ id, close }: { id: number; close: () => void }) {
  const { schema, projectId, onDef } = useBuilderEnv();
  const query = useQuery(questionQuery(id));
  return <QueryView query={query} loading={<Skeleton lines={2} />}>
    {(question) => {
      const next = savedSource(question, projectId, schema);
      return <div className="flex flex-col gap-3 px-3 pb-2">
        <h3 className="font-medium"><bdi>{question.title}</bdi></h3>
        {next ? <>
          <Hint>{t('builder.saved_hint')}</Hint>
          <Button onClick={() => { onDef?.(next); close(); }}>{t('builder.next_stage')}</Button>
        </> : <p role="alert" className="text-label text-down">{t('builder.saved_unavailable')}</p>}
      </div>;
    }}
  </QueryView>;
}

function SavedList({ choose }: { choose: (id: number) => void }) {
  const { projectId } = useBuilderEnv();
  const [text, setText] = useState('');
  const query = useQuery(questionListQuery(null));
  return <QueryView query={query} loading={<Skeleton lines={3} />}>
    {(questions) => {
      const matches = questions.filter((q) => q.project_id === projectId && q.title.toLocaleLowerCase().includes(text.trim().toLocaleLowerCase()));
      return <>
        <SearchField label={t('builder.saved_search')} value={text} onChange={setText} />
        {!matches.length && (text ? <NoMatches /> : <p className="p-3 text-label">{t('builder.no_saved')}</p>)}
        {matches.map((q) => <OptionRow key={q.id} onPick={() => choose(q.id)}><bdi>{q.title}</bdi></OptionRow>)}
      </>;
    }}
  </QueryView>;
}

export function FromQuestion({ label = t('builder.saved_from') }: { label?: string }) {
  const [anchor, open] = useState<HTMLElement | null>(null);
  const [id, choose] = useState<number | null>(null);
  const close = () => { open(null); choose(null); };
  return <div className="mt-3">
    <Button aria-haspopup="dialog" onClick={(event) => open(event.currentTarget)} className="max-phone:h-11">{label}</Button>
    {anchor && <Panel title={t('builder.saved_from')} anchor={anchor} onClose={close} {...(id ? { onBack: () => choose(null) } : {})}>
      <PanelBody>{id ? <SavedChoice id={id} close={close} /> : <SavedList choose={choose} />}</PanelBody>
    </Panel>}
  </div>;
}
