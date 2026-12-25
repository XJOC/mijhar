import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { questionListQuery, questionQuery } from '../../api/questions';
import { Button } from '../../components/Button';
import { QueryView } from '../../components/QueryView';
import { Skeleton } from '../../components/Skeleton';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { useBuilderEnv } from './BuilderContext';
import { NoMatches, OptionRow, SearchField } from './Options';
import { Panel, PanelBody } from './Panel';
import { displayName, nameSearch, rowsHeld, tableLabel } from './labels';
import { savedSource } from './stages';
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
  const found = nameSearch(text);
  const shown = schema.tables.filter((table) => found(table.name, tableLabel(labels, table.name)));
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
            <span className="text-label text-muted">{rowsHeld(table.approx_rows)}</span>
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
          {/* The row that was pressed is gone, and this is what it led to. */}
          <Button autoFocus onClick={() => { onDef?.(next); close(); }}>{t('builder.next_stage')}</Button>
        </> : <p role="alert" className="text-label text-down">{t('builder.saved_unavailable')}</p>}
      </div>;
    }}
  </QueryView>;
}

function SavedList({ choose }: { choose: (id: number) => void }) {
  const { projectId } = useBuilderEnv();
  const [text, setText] = useState('');
  const query = useQuery(questionListQuery(null));
  // Over the list and not of it, so a name can be typed before the list is here.
  return <>
    <SearchField label={t('builder.saved_search')} value={text} onChange={setText} />
    <QueryView query={query} loading={<Skeleton lines={3} />}>
      {(questions) => {
        const found = nameSearch(text);
        const matches = questions.filter((q) => q.project_id === projectId && found(q.title));
        return <>
          {!matches.length && (text ? <NoMatches /> : <p className="p-3 text-label">{t('builder.no_saved')}</p>)}
          {matches.map((q) => <OptionRow key={q.id} onPick={() => choose(q.id)}><bdi>{q.title}</bdi></OptionRow>)}
        </>;
      }}
    </QueryView>
  </>;
}

/** A question already saved, as what this one reads. `className` is the look of the other ways to start beside it. */
export function FromQuestion({ className }: { className: string }) {
  const [anchor, open] = useState<HTMLElement | null>(null);
  const [id, choose] = useState<number | null>(null);
  const close = () => { open(null); choose(null); };
  return <>
    <button type="button" aria-haspopup="dialog" onClick={(event) => open(event.currentTarget)} className={className}>
      <Icon name="bookmark" />
      {t('shelf.saved')}
    </button>
    {anchor && <Panel title={t('builder.saved_from')} anchor={anchor} onClose={close} {...(id ? { onBack: () => choose(null) } : {})}>
      <PanelBody>{id ? <SavedChoice id={id} close={close} /> : <SavedList choose={choose} />}</PanelBody>
    </Panel>}
  </>;
}
