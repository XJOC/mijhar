import { useEffect, useRef, useState, type ReactNode } from 'react';

import type { BuilderJoin } from '../../api/builder';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { useBuilderEnv } from './BuilderContext';
import { chosenAt, isKey, type ColumnAction, type PickedColumn } from './columnActions';
import { keysLast, pickGroups, searchGroups, type PickColumn, type PickGroup } from './columnPicker';
import { fnWord } from './fnWords';
import { GroupHeading, NoMatches, OptionRow, SearchField } from './Options';
import { Panel, PanelBody } from './Panel';
import { STEP_TITLE } from './Step';
import { ColumnIcon, Id, TableColumnName, TableName, typeWord, UsedMark } from './ui';

interface ColumnPanelProps {
  anchor: HTMLElement | null;
  /** What picking a column does, which names the panel and decides which columns it lists. */
  action: ColumnAction;
  onPick: (picked: PickedColumn) => void;
  onBack?: () => void;
  onClose: () => void;
}

/** The sentence the picked column ends: "مجموع…", "قسّم حسب…", "رتّب حسب…". */
function sentence(action: ColumnAction): string {
  if (action.zone === 'measure') return `${fnWord(action.fn)}…`;
  return `${t(action.zone === 'sort' ? 'shelf.sort' : STEP_TITLE[action.zone])}…`;
}

interface ColumnsProps extends Pick<ColumnPanelProps, 'action' | 'onPick'> {
  columns: readonly PickColumn[];
  /** What brings their table, when the question does not have it yet. */
  join?: BuilderJoin | null;
  /** Under the name of their table. */
  indent?: boolean;
}

function Columns({ columns, join = null, action, onPick, indent = false }: ColumnsProps) {
  const { def } = useBuilderEnv();
  return columns.map(({ ref, name, info }) => {
    const picked = { ref, join };
    return (
      <OptionRow key={name} indent={indent} onPick={() => onPick(picked)}>
        <ColumnIcon column={ref} info={info} />
        <span className="min-w-0 flex-1">
          {'table' in ref ? <TableColumnName table={ref.table} name={name} /> : <Id>{name}</Id>}
          <span className="sr-only"> {typeWord(info)}</span>
        </span>
        {chosenAt(def, picked, action) >= 0 && <UsedMark />}
      </OptionRow>
    );
  });
}

const TABLE_ROW =
  'flex min-h-control w-full items-center gap-2.5 px-3 py-1 text-start text-control font-medium transition-colors duration-150 ease-standard hover:bg-panel-2 focus-visible:bg-panel-2 focus-visible:outline-offset-[-2px]';

interface OtherTableProps extends Pick<ColumnPanelProps, 'action' | 'onPick'> {
  group: PickGroup;
  open: boolean;
  /** Absent while a search shows what it found of every table. */
  onToggle?: () => void;
}

/** A table joined to the question, or that will be with the column picked from it: its name, and its columns on asking. */
function OtherTable({ group, open, onToggle, ...choice }: OtherTableProps) {
  const { schema } = useBuilderEnv();
  const root = useRef<HTMLDivElement>(null);
  const name = <TableName table={group.table ?? ''} />;
  // The last line in sight would open out of sight.
  useEffect(() => {
    if (open) root.current?.scrollIntoView({ block: 'nearest' });
  }, [open]);
  return (
    <div ref={root}>
      {onToggle === undefined ? <GroupHeading>{name}</GroupHeading> : (
        <button type="button" aria-expanded={open} onClick={onToggle} className={TABLE_ROW}>
          <Icon name="table" size={18} className="text-muted" />
          <span className="min-w-0 flex-1">{name}</span>
          <Icon name="chevronDown" size={16} className={`text-ink-2 ${open ? 'rotate-180' : ''}`} />
        </button>
      )}
      {open && <Columns columns={keysLast(group.columns, schema)} join={group.join} indent {...choice} />}
    </div>
  );
}

const isOwn = ({ role }: PickGroup) => role === 'base' || role === 'computed';

/** One part of the list, parted from the one before it by a hairline. */
function Part({ children }: { children: ReactNode }) {
  return <div className="border-seam not-first:mt-1 not-first:border-t not-first:pt-1">{children}</div>;
}

/**
 * The one column picker: the question's own columns to press at once, a line for each table a foreign key reaches, then
 * the keys, which say less than the tables they lead to. A search reads them all.
 */
export function ColumnPanel({ anchor, action, onPick, onBack, onClose }: ColumnPanelProps) {
  const { def, schema, labels } = useBuilderEnv();
  const [text, setText] = useState('');
  const all = pickGroups(def, schema, action.zone, action.zone === 'measure' ? action.fn : undefined);
  // With nothing to pick in the question's own table, the first of the others is what was come for.
  const [opened, setOpened] = useState(() => (all.some(isOwn) ? null : (all[0]?.table ?? null)));
  const searching = text.trim() !== '';
  const groups = searchGroups(all, text, labels);
  const own = groups.filter(isOwn).flatMap((group) => group.columns);
  const others = groups.filter((group) => !isOwn(group));
  const keys = own.filter(({ ref }) => isKey(schema, ref));
  const words = own.filter(({ ref }) => !isKey(schema, ref));
  const choice = { action, onPick };
  const [only, second] = groups.flatMap((group) => group.columns.map(({ ref }) => ({ ref, join: group.join })));
  const pickOnly = () => searching && only !== undefined && second === undefined && onPick(only);
  return (
    <Panel title={sentence(action)} anchor={anchor} onClose={onClose} onDone={pickOnly} {...(onBack === undefined ? {} : { onBack })}>
      <SearchField value={text} onChange={setText} label={t('builder.search_column')} />
      <PanelBody>
        {groups.length === 0 && <NoMatches />}
        <div>
          {words.length > 0 && <Part><Columns columns={words} {...choice} /></Part>}
          {others.length > 0 && (
            <Part>
              {others.map((group) => (
                <OtherTable
                  key={group.table}
                  group={group}
                  open={searching || opened === group.table}
                  {...(searching ? {} : { onToggle: () => setOpened(opened === group.table ? null : group.table) })}
                  {...choice}
                />
              ))}
            </Part>
          )}
          {keys.length > 0 && <Part><Columns columns={keys} {...choice} /></Part>}
        </div>
      </PanelBody>
    </Panel>
  );
}
