import { useState } from 'react';

import type { ColumnRef } from '../../api/builder';
import { t } from '../../i18n';
import { useBuilderEnv } from './BuilderContext';
import { pickGroups } from './columnPicker';
import { GroupHeading } from './Options';
import { Panel, PanelBody, PanelFooter } from './Panel';
import { sameRef } from './refs';
import { Id, TableColumnName, TableName } from './ui';

interface Props {
  anchor: HTMLElement | null;
  columns: ColumnRef[];
  onSave: (columns: ColumnRef[]) => void;
  onClose: () => void;
}

/** "الأعمدة": which columns the rows show when the question has no summary. All of the base table's, or a pick. */
export function ColumnsPanel({ anchor, columns, onSave, onClose }: Props) {
  const { def, schema } = useBuilderEnv();
  const groups = pickGroups(def, schema, 'column').filter((group) => group.role !== 'related');
  const all = groups.flatMap((group) => group.columns.map((column) => column.ref));
  const base = groups.find((group) => group.role === 'base')?.columns.map((column) => column.ref) ?? [];
  const [chosen, setChosen] = useState<ColumnRef[]>(columns.length === 0 ? base : columns);
  const has = (ref: ColumnRef) => chosen.some((item) => sameRef(item, ref));
  const toggle = (ref: ColumnRef, on: boolean) => setChosen(on ? [...chosen, ref] : chosen.filter((item) => !sameRef(item, ref)));
  // The question's own order, whatever order the boxes were ticked in; every base column and nothing else is `[]`.
  const ordered = all.filter(has);
  const everyBase = ordered.length === base.length && base.every(has);
  const done = () => ordered.length > 0 && onSave(everyBase ? [] : ordered);
  return (
    <Panel title={t('builder.columns_title')} anchor={anchor} onClose={onClose} onDone={done}>
      <PanelBody>
        {groups.map((group) => (
          <div key={`${group.role}:${group.table ?? ''}`}>
            <GroupHeading>{group.table === null ? t('builder.computed_group') : <TableName table={group.table} />}</GroupHeading>
            {group.columns.map((column) => (
              <label key={column.name} className="flex min-h-control cursor-pointer items-center gap-2.5 px-3 text-control hover:bg-panel-2 max-phone:min-h-11">
                <input type="checkbox" checked={has(column.ref)} onChange={(event) => toggle(column.ref, event.target.checked)} className="size-4 accent-accent" />
                {'table' in column.ref ? <TableColumnName table={column.ref.table} name={column.name} /> : <Id>{column.name}</Id>}
              </label>
            ))}
          </div>
        ))}
      </PanelBody>
      <PanelFooter onDone={done} doneDisabled={ordered.length === 0} />
    </Panel>
  );
}
