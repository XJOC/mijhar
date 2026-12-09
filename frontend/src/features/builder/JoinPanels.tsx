import { useState } from 'react';

import type { BuilderJoin, JoinKind } from '../../api/builder';
import { Button } from '../../components/Button';
import { t } from '../../i18n';
import { useBuilderEnv } from './BuilderContext';
import { joinDirection } from './joinDirection';
import { JoinSentence } from './JoinSentence';
import { suggestJoins } from './joinSuggestions';
import { GroupHeading, NameSelect, OptionRow, RadioRow } from './Options';
import { Panel, PanelBody, PanelFooter } from './Panel';
import { Id, Hint, TableName } from './ui';
import { questionTables } from './validateRefs';
import { Icon } from '../../components/icons';

interface JoinAddProps {
  anchor: HTMLElement | null;
  onAdd: (join: BuilderJoin) => void;
  onClose: () => void;
}

function columnsOf(schema: { tables: { name: string; columns: { name: string }[] }[] }, table: string): string[] {
  return schema.tables.find((item) => item.name === table)?.columns.map((column) => column.name) ?? [];
}

/** "ربط يدوي": a table, a column of a table in the question, and the matching column of the other table. */
function ManualJoin({ onAdd }: { onAdd: (join: BuilderJoin) => void }) {
  const { def, schema } = useBuilderEnv();
  const inQuestion = questionTables(def);
  const others = schema.tables.filter((table) => !inQuestion.includes(table.name));
  const [table, setTable] = useState(others[0]?.name ?? '');
  const [from, setFrom] = useState(def.table);
  const [column, setColumn] = useState(columnsOf(schema, def.table)[0] ?? '');
  const [refColumn, setRefColumn] = useState(columnsOf(schema, others[0]?.name ?? '')[0] ?? '');
  if (others.length === 0) {
    return null;
  }
  const pickTable = (next: string) => {
    setTable(next);
    setRefColumn(columnsOf(schema, next)[0] ?? '');
  };
  const pickFrom = (next: string) => {
    setFrom(next);
    setColumn(columnsOf(schema, next)[0] ?? '');
  };
  return (
    <>
      <GroupHeading>{t('builder.join_manual_title')}</GroupHeading>
      <NameSelect label={t('builder.join_table')} value={table} names={others.map((item) => item.name)} onChange={pickTable} />
      <NameSelect label={t('builder.join_from_table')} value={from} names={inQuestion} onChange={pickFrom} />
      <NameSelect label={t('builder.join_from_column')} value={column} names={columnsOf(schema, from)} onChange={setColumn} />
      <NameSelect label={t('builder.join_ref_column')} value={refColumn} names={columnsOf(schema, table)} onChange={setRefColumn} />
      <div className="flex justify-end px-3 pt-1 pb-2">
        <Button onClick={() => onAdd({ table, kind: 'left', from, column, ref_column: refColumn })} disabled={column === '' || refColumn === ''}>
          {t('builder.join_manual_add')}
        </Button>
      </div>
    </>
  );
}

/** "ربط جدول": the foreign-key suggestions, each with a sentence, then a manual join. */
export function JoinAddPanel({ anchor, onAdd, onClose }: JoinAddProps) {
  const { def, schema } = useBuilderEnv();
  const suggestions = suggestJoins(def, schema);
  return (
    <Panel title={t('builder.join_add')} anchor={anchor} onClose={onClose}>
      <PanelBody>
        {suggestions.length > 0 ? (
          <>
            <GroupHeading>{t('builder.join_suggested')}</GroupHeading>
            {suggestions.map(({ direction, join }) => (
              <OptionRow key={join.table} onPick={() => onAdd(join)}>
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="flex items-center gap-2">
                    <Icon name="link" size={14} className="text-muted" />
                    <TableName table={join.table} />
                  </span>
                  <span className="text-label text-ink-2 text-pretty">
                    <JoinSentence join={join} direction={direction} />
                  </span>
                </span>
              </OptionRow>
            ))}
          </>
        ) : (
          <p className="px-3 text-label text-muted text-pretty">
            {t('builder.join_none_before')} <Id>{def.table}</Id> {t('builder.join_none_after')}
          </p>
        )}
        <ManualJoin onAdd={onAdd} />
      </PanelBody>
    </Panel>
  );
}

interface JoinEditProps {
  anchor: HTMLElement | null;
  join: BuilderJoin;
  onChange: (kind: JoinKind) => void;
  onRemove: () => void;
  onClose: () => void;
}

/** A join's two kinds, each named by what it keeps (docs/design/builder.md, Joins). */
export function JoinEditPanel({ anchor, join, onChange, onRemove, onClose }: JoinEditProps) {
  const { schema } = useBuilderEnv();
  const [kind, setKind] = useState<JoinKind>(join.kind);
  return (
    <Panel
      title={
        <>
          {t('builder.join_of')} <Id>{join.table}</Id>
        </>
      }
      anchor={anchor}
      onClose={onClose}
      onDone={() => onChange(kind)}
    >
      <PanelBody>
        <Hint>
          <span className="px-3">
            <JoinSentence join={join} direction={joinDirection(join, schema)} />
          </span>
        </Hint>
        <RadioRow
          name="join-kind"
          checked={kind === 'left'}
          onChange={() => setKind('left')}
          title={
            <>
              {t('builder.join_keeps')} <Id>{join.from}</Id>
            </>
          }
          note={
            <>
              {t('builder.join_left_note_before')} <Id>{join.table}</Id> {t('builder.join_left_note_after')}
            </>
          }
        />
        <RadioRow
          name="join-kind"
          checked={kind === 'inner'}
          onChange={() => setKind('inner')}
          title={t('builder.join_matching')}
          note={
            <>
              {t('builder.join_inner_note_before')} <Id>{join.from}</Id> {t('builder.join_inner_note_after')} <Id>{join.table}</Id>.
            </>
          }
        />
      </PanelBody>
      <PanelFooter onRemove={onRemove} onDone={() => onChange(kind)} />
    </Panel>
  );
}
