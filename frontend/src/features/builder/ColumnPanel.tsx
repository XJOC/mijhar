import { useState } from 'react';

import type { BuilderJoin, ColumnMeasure, ColumnRef } from '../../api/builder';
import { t } from '../../i18n';
import { useBuilderEnv } from './BuilderContext';
import type { ColumnPurpose } from './columnInfo';
import { pickGroups, searchGroups, type PickGroup } from './columnPicker';
import { GroupHeading, NoMatches, OptionRow, SearchField } from './Options';
import { Panel, PanelBody } from './Panel';
import { ColumnIcon, Id, TableColumnName, TableName, typeWord } from './ui';

/** A column the person picked, with the join that must come with it when its table is only related. */
export interface PickedColumn {
  ref: ColumnRef;
  join: BuilderJoin | null;
}

interface ColumnPanelProps {
  anchor: HTMLElement | null;
  title: string;
  purpose: ColumnPurpose;
  /** For a measure: the function decides which kinds are listed. */
  fn?: ColumnMeasure['fn'];
  onPick: (picked: PickedColumn) => void;
  onBack?: () => void;
  onClose: () => void;
}

function Heading({ group }: { group: PickGroup }) {
  if (group.role === 'computed') {
    return <GroupHeading>{t('builder.computed_group')}</GroupHeading>;
  }
  if (group.role === 'related') {
    return (
      <GroupHeading>
        <TableName table={group.table ?? ''} />
        <span>
          {t('builder.via')} <Id>{group.via ?? ''}</Id>
        </span>
      </GroupHeading>
    );
  }
  return (
    <GroupHeading>
      <TableName table={group.table ?? ''} />
      {group.role === 'joined' && <span>{t('builder.joined')}</span>}
    </GroupHeading>
  );
}

function Columns({ group, onPick }: { group: PickGroup; onPick: (picked: PickedColumn) => void }) {
  return group.columns.map((column) => (
    <OptionRow key={column.name} indent={group.role === 'related'} onPick={() => onPick({ ref: column.ref, join: group.join })}>
      <ColumnIcon column={column.ref} info={column.info} />
      <span className="min-w-0 flex-1">
        {'table' in column.ref ? <TableColumnName table={column.ref.table} name={column.name} /> : <Id>{column.name}</Id>}
      </span>
      <span className="text-label text-muted">{typeWord(column.info)}</span>
    </OptionRow>
  ));
}

/** The one column picker: a search over the base table, joined tables, computed columns, then related tables. */
export function ColumnPanel({ anchor, title, purpose, fn, onPick, onBack, onClose }: ColumnPanelProps) {
  const { def, schema } = useBuilderEnv();
  const [text, setText] = useState('');
  const groups = searchGroups(pickGroups(def, schema, purpose, fn), text);
  const firstRelated = groups.findIndex((group) => group.role === 'related');
  return (
    <Panel title={title} anchor={anchor} onClose={onClose} {...(onBack === undefined ? {} : { onBack })}>
      <SearchField value={text} onChange={setText} label={t('builder.search_column')} />
      <PanelBody>
        {groups.length === 0 && <NoMatches />}
        {groups.map((group, index) => (
          <div key={`${group.role}:${group.table ?? ''}`}>
            {index === firstRelated && <GroupHeading>{t('builder.related_intro')}</GroupHeading>}
            <Heading group={group} />
            <Columns group={group} onPick={onPick} />
          </div>
        ))}
      </PanelBody>
    </Panel>
  );
}
