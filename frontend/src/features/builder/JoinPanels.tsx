import { useState } from 'react';

import type { BuilderJoin } from '../../api/builder';
import type { Schema } from '../../api/types';
import { Button } from '../../components/Button';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { useBuilderEnv } from './BuilderContext';
import { joinDirection } from './joinDirection';
import { JoinSentence } from './JoinSentence';
import { suggestJoins, type JoinSuggestion } from './joinSuggestions';
import { JoinGlyph, JoinKeys, validKeys } from './JoinKeys';
import { JoinStats } from './JoinStats';
import { tableLabel } from './labels';
import { GroupHeading, NameSelect, NoMatches, OptionRow, RadioRow, SearchField } from './Options';
import { Panel, PanelBody, PanelFooter } from './Panel';
import { Id, Hint, TableName } from './ui';
import { questionTables } from './validateRefs';

interface JoinAddProps {
  anchor: HTMLElement | null;
  onAdd: (join: BuilderJoin) => void;
  onClose: () => void;
}

function columnsOf(schema: Schema, table: string): string[] {
  return schema.tables.find((item) => item.name === table)?.columns.map((column) => column.name) ?? [];
}

type ManualProps = JoinAddProps & { initial: string; tables: string[]; back: () => void };

function ManualJoin({ anchor, initial, tables, back, onAdd, onClose }: ManualProps) {
  const { def, schema } = useBuilderEnv();
  const [table, setTable] = useState(initial);
  const [from, setFrom] = useState(def.table);
  const [column, setColumn] = useState(columnsOf(schema, def.table)[0] ?? '');
  const [refColumn, setRefColumn] = useState(columnsOf(schema, initial)[0] ?? '');
  const pickTable = (next: string) => {
    setTable(next);
    setRefColumn(columnsOf(schema, next)[0] ?? '');
  };
  const pickFrom = (next: string) => {
    setFrom(next);
    setColumn(columnsOf(schema, next)[0] ?? '');
  };
  const ready = table !== '' && column !== '' && refColumn !== '';
  const done = () => {
    if (ready) onAdd({ table, kind: 'left', from, column, ref_column: refColumn });
  };
  return (
    <Panel title={t('builder.join_manual_title')} anchor={anchor} onBack={back} onClose={onClose}>
      <PanelBody>
        <NameSelect label={t('builder.join_from_table')} value={from} names={questionTables(def)} onChange={pickFrom} />
        <NameSelect label={t('builder.join_from_column')} value={column} names={columnsOf(schema, from)} onChange={setColumn} />
        <div className="mt-1 border-t border-seam pt-1">
          <NameSelect label={t('builder.join_table')} value={table} names={tables} placeholder={t('builder.pick_table')} onChange={pickTable} />
          {table && <NameSelect label={t('builder.join_ref_column')} value={refColumn} names={columnsOf(schema, table)} onChange={setRefColumn} />}
        </div>
      </PanelBody>
      <div className="flex shrink-0 items-center justify-between gap-3 border-t border-seam px-3 py-2.5">
        <bdi dir="ltr" className="min-w-0 truncate font-mono text-mono-small text-ink-2">
          {ready && `${column} = ${refColumn}`}
        </bdi>
        <Button variant="primary" onClick={done} disabled={!ready} className="max-phone:h-11">{t('builder.join_manual_add')}</Button>
      </div>
    </Panel>
  );
}

function SuggestedJoin({ suggestion, onAdd }: { suggestion: JoinSuggestion; onAdd: JoinAddProps['onAdd'] }) {
  const { join, direction } = suggestion;
  const reverse = direction === 'one_to_many';
  return (
    <OptionRow onPick={() => onAdd(join)}>
      <Icon name="table" className="text-accent-text" />
      <span className="flex min-w-0 flex-1 flex-col items-start gap-0.5 py-1.5">
        <span className="max-w-full font-medium text-ink [&>bdi]:text-code"><TableName table={join.table} /></span>
        <bdi dir="ltr" className="flex max-w-full items-center gap-2 text-muted">
          <Id className={reverse ? 'max-w-[45%] shrink-0' : ''}>{join.column}</Id>
          <Icon name="arrowUp" size={16} className={`text-accent-text ${reverse ? '-rotate-90' : 'rotate-90'}`} />
          <span className="sr-only"> = </span>
          <Id className={reverse ? '' : 'max-w-[45%] shrink-0'}>{join.ref_column}</Id>
        </bdi>
        {reverse && <span className="text-label-small text-warn">{t('builder.join_repeat')}</span>}
      </span>
      <Icon name="plus" className="text-accent-text" />
    </OptionRow>
  );
}

interface ChoicesProps {
  suggestions: JoinSuggestion[];
  manual: string[];
  searching: boolean;
  onAdd: JoinAddProps['onAdd'];
  onManual: (table: string) => void;
}

function JoinChoices({ suggestions, manual, searching, onAdd, onManual }: ChoicesProps) {
  const { def } = useBuilderEnv();
  if (!suggestions.length && !manual.length) {
    return searching ? <NoMatches /> : (
      <p className="px-3 py-2 text-label text-muted">
        {t('builder.join_none_before')} <TableName table={def.table} /> {t('builder.join_none_after')}
      </p>
    );
  }
  return (
    <>
      {questionTables(def).map((from) => {
        const rows = suggestions.filter(({ join }) => join.from === from);
        return rows.length > 0 && (
          <div key={from}>
            <GroupHeading>{t('builder.join_suggested')} <TableName table={from} /></GroupHeading>
            <div className="divide-y divide-seam">
              {rows.map((row) => <SuggestedJoin key={row.join.table} suggestion={row} onAdd={onAdd} />)}
            </div>
          </div>
        );
      })}
      {manual.length > 0 && (
        <div>
          <GroupHeading>{t('builder.join_manual_title')}</GroupHeading>
          {manual.map((name) => (
            <OptionRow key={name} onPick={() => onManual(name)}>
              <Icon name="table" size={16} className="text-muted" />
              <span className="min-w-0 flex-1"><TableName table={name} /></span>
              <Icon name="chevronForward" size={16} className="text-muted rtl:rotate-180" />
            </OptionRow>
          ))}
        </div>
      )}
    </>
  );
}

export function JoinAddPanel({ anchor, onAdd, onClose }: JoinAddProps) {
  const { def, schema, labels } = useBuilderEnv();
  const [text, setText] = useState('');
  const [manual, setManual] = useState<string | null>(null);
  const used = new Set(questionTables(def));
  const tables = schema.tables.map((table) => table.name).filter((name) => !used.has(name));
  if (manual !== null) {
    return <ManualJoin anchor={anchor} initial={manual} tables={tables} onAdd={onAdd} onClose={onClose} back={() => setManual(null)} />;
  }
  const needle = text.trim().toLowerCase();
  const match = (name: string) => name.toLowerCase().includes(needle);
  const byTable = (name: string) => match(name) || match(tableLabel(labels, name) ?? '');
  const all = suggestJoins(def, schema);
  const suggestions = all.filter(({ join }) => byTable(join.table) || match(join.column) || match(join.ref_column));
  const linked = new Set(all.map(({ join }) => join.table));
  const others = needle ? tables.filter((name) => !linked.has(name) && byTable(name)) : [];
  return (
    <Panel title={t('builder.join_add')} anchor={anchor} onClose={onClose}>
      {tables.length > 0 && <SearchField value={text} onChange={setText} label={t('builder.join_search')} />}
      <PanelBody>
        {tables.length === 0
          ? <p className="px-3 py-2 text-label text-muted">{t('builder.join_no_tables')}</p>
          : <JoinChoices suggestions={suggestions} manual={others} searching={!!needle} onAdd={onAdd} onManual={setManual} />}
      </PanelBody>
      {tables.length > 0 && (
        <button type="button" onClick={() => setManual('')}
          className="flex min-h-12 shrink-0 items-center justify-between gap-2 border-t border-seam-strong px-3 text-control font-medium text-accent-text hover:bg-panel-2">
          {t('builder.join_manual_title')} <Icon name="chevronForward" className="rtl:rotate-180" />
        </button>
      )}
    </Panel>
  );
}

interface JoinEditProps {
  anchor: HTMLElement | null;
  index: number;
  join: BuilderJoin;
  onChange: (join: BuilderJoin) => void;
  onRemove: () => void;
  onClose: () => void;
}

/** Join kinds, each named by what it keeps (docs/design/builder.md, Joins). */
export function JoinEditPanel({ anchor, index, join: initial, onChange, onRemove, onClose }: JoinEditProps) {
  const { schema } = useBuilderEnv();
  const [join, change] = useState(initial);
  const done = () => { if (validKeys(join)) onChange(join); };
  return (
    <Panel
      title={
        <>
          {t('builder.join_of')} <TableName table={join.table} />
        </>
      }
      anchor={anchor}
      onClose={onClose}
      onDone={done}
    >
      <PanelBody>
        <Hint>
          <span className="block px-3">
            <JoinSentence join={join} direction={joinDirection(join, schema)} />
          </span>
        </Hint>
        <div className="grid shrink-0 gap-1">
          <RadioRow
            name="join-kind"
            checked={join.kind === 'left'}
            onChange={() => change({ ...join, kind: 'left' })}
            title={
              <>
                <JoinGlyph kind="left" /> {t('builder.join_keeps')} <TableName table={join.from} />
              </>
            }
            note={
              <>
                {t('builder.join_left_note_before')} <TableName table={join.table} /> {t('builder.join_left_note_after')}
              </>
            }
          />
          <RadioRow
            name="join-kind"
            checked={join.kind === 'inner'}
            onChange={() => change({ ...join, kind: 'inner' })}
            title={<><JoinGlyph kind="inner" /> {t('builder.join_matching')}</>}
            note={
              <>
                {t('builder.join_inner_note_before')} <TableName table={join.from} /> {t('builder.join_inner_note_after')} <TableName table={join.table} />.
              </>
            }
          />
          <RadioRow name="join-kind" checked={join.kind === 'right_outer'} onChange={() => change({ ...join, kind: 'right_outer' })}
            title={<><JoinGlyph kind="right_outer" /> {t('builder.join_keeps')} <TableName table={join.table} /></>}
            note={t('builder.right_note')} />
        </div>
        <JoinKeys join={join} change={change} />
        {/* It counts the join the question has, so a changed one has to be saved first. */}
        {join === initial && <JoinStats index={index} />}
      </PanelBody>
      <PanelFooter onRemove={onRemove} onDone={done} doneDisabled={!validKeys(join)} />
    </Panel>
  );
}
