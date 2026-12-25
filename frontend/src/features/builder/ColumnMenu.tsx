import type { ReactNode } from 'react';

import type { BuilderDef, ColumnRef } from '../../api/builder';
import { Icon } from '../../components/icons';
import { moveMenuFocus } from '../../components/menuFocus';
import { t } from '../../i18n';
import { useBuilderEnv } from './BuilderContext';
import { BuilderIcon } from './builderIcons';
import { applyColumnAction, columnActions, type ColumnAction, type PickedColumn, type Zone } from './columnActions';
import { columnItem, type ColumnItem } from './columnItem';
import { fnWord } from './MeasurePanels';
import { Panel, PanelBody } from './Panel';
import type { OpenPanel, PanelState } from './panelState';
import { isComputedRef, sameRef } from './refs';
import { Id } from './ui';

/** Where the question already has this very choice, or -1. A condition may repeat, so it never counts. */
export function chosenAt(def: BuilderDef, column: PickedColumn, action: ColumnAction): number {
  switch (action.zone) {
    case 'measure':
      return def.measures.findIndex((m) => m.fn !== 'count' && m.fn === action.fn && sameRef(m.column, column.ref));
    case 'breakdown':
      return def.breakdowns.findIndex((b) => sameRef(b.column, column.ref));
    case 'sort':
      return def.sort.findIndex((s) => !('result' in s.by) && sameRef(s.by, column.ref));
    case 'condition':
      return -1;
  }
}

/** The editor of a choice the question already has, so picking it again changes it instead of adding a twin. */
export function chosenEditor(def: BuilderDef, column: PickedColumn, action: ColumnAction): PanelState | null {
  const index = chosenAt(def, column, action);
  const measure = def.measures[index];
  const breakdown = def.breakdowns[index];
  const sort = def.sort[index];
  if (action.zone === 'measure') return measure ? { kind: 'measure', index, draft: measure, join: null } : null;
  if (action.zone === 'breakdown') return breakdown ? { kind: 'break', index, draft: breakdown, join: null } : null;
  return action.zone === 'sort' && sort ? { kind: 'sort', index, draft: sort } : null;
}

const WORD = { breakdown: 'shelf.split', condition: 'shelf.filter', sort: 'shelf.sort' } as const;

function actionWord(action: ColumnAction): string {
  return action.zone === 'measure' ? fnWord(action.fn) : t(WORD[action.zone]);
}

const ICON = { measure: 'sum', condition: 'funnel', sort: 'sort' } as const;

function ActionIcon({ zone }: { zone: Zone }) {
  return zone === 'breakdown' ? <Icon name="bars" size={16} className="text-ink-2" /> : <BuilderIcon name={ICON[zone]} size={16} className="text-ink-2" />;
}

const ROW =
  'flex min-h-10 w-full items-center gap-2.5 px-3 py-1.5 text-start text-control hover:bg-panel-2 focus-visible:bg-panel-2 focus-visible:outline-offset-[-2px] max-phone:min-h-11';

interface ActionListProps {
  item: ColumnItem;
  onChoose: (action: ColumnAction) => void;
  /** Only a computed column, and only for someone who may write its expression. */
  onEdit?: (() => void) | undefined;
  onLabels: () => void;
}

/** Each thing the column can do, named with the column, so a line reads as a whole sentence. */
export function ColumnActionList({ item, onChoose, onEdit, onLabels }: ActionListProps) {
  const { def, schema } = useBuilderEnv();
  const name = item.label ?? item.name;
  const actions = columnActions(def, schema, item.column);
  // What sums a column up, then what it does to the rows.
  const firstOfRows = actions.findIndex((action) => action.zone !== 'measure');
  return (
    <div role="menu" aria-label={name} onKeyDown={moveMenuFocus}>
      {actions.map((action, index) => {
        const chosen = chosenAt(def, item.column, action) >= 0;
        return (
          <button
            key={action.zone === 'measure' ? action.fn : action.zone}
            type="button"
            role="menuitem"
            data-first={index === 0 ? true : undefined}
            onClick={() => onChoose(action)}
            className={`${ROW} ${index > 0 && index === firstOfRows ? 'border-t border-seam' : ''}`}
          >
            <ActionIcon zone={action.zone} />
            <span className="min-w-0 flex-1 wrap-anywhere">
              {actionWord(action)} <bdi>{name}</bdi>
            </span>
            {chosen && (
              <>
                <Icon name="check" size={16} className="text-accent-text" />
                <span className="sr-only">{t('shelf.used')}</span>
              </>
            )}
          </button>
        );
      })}
      {onEdit && (
        <button type="button" role="menuitem" onClick={onEdit} className={`${ROW} border-t border-seam`}>
          <Icon name="edit" size={16} className="text-ink-2" />
          {t('shelf.edit_computed')}
        </button>
      )}
      <button type="button" role="menuitem" onClick={onLabels} className={`${ROW} border-t border-seam`}>
        <Icon name="settings" size={16} className="text-ink-2" />
        {t('builder.column_edit')}
      </button>
    </div>
  );
}

/** The one place that says a column's own name beside the admin's, for whoever writes SQL too. */
function ColumnTitle({ item }: { item: ColumnItem }): ReactNode {
  if (item.label === null) return <Id>{item.name}</Id>;
  return <>{item.label} <Id className="font-normal text-muted">{item.name}</Id></>;
}

interface ColumnMenuProps {
  column: ColumnRef;
  /** The column's head over the rows. */
  anchor: HTMLElement;
  /** The step the choice stands in, where the focus follows it. */
  onStep: (zone: Zone) => void;
  onOpen: OpenPanel;
  /** How the column is named and shown. */
  onLabels: () => void;
  onClose: () => void;
}

/** What a column can do, beside its head: the question changes at once, or an editor asks for what is missing. */
export function ColumnMenu({ column, anchor, onStep, onOpen, onLabels, onClose }: ColumnMenuProps) {
  const env = useBuilderEnv();
  const { def, schema, labels, limited, onDef } = env;
  const item = columnItem(def, schema, labels, column);
  if (item === null) return null;
  const then = (run: () => void) => () => {
    onClose();
    run();
  };
  const choose = (action: ColumnAction) => {
    onStep(action.zone);
    const editor = chosenEditor(def, item.column, action);
    const result = editor ? { open: editor } : applyColumnAction(def, schema, item.column, action);
    if ('open' in result) onOpen(result.open, anchor);
    else onDef?.(result.def);
  };
  const computed = isComputedRef(column) ? def.computed.findIndex((c) => c.name === column.computed) : -1;
  return (
    <Panel title={<ColumnTitle item={item} />} anchor={anchor} onClose={onClose}>
      <PanelBody>
        <ColumnActionList
          item={item}
          onChoose={(action) => then(() => choose(action))()}
          onEdit={limited || computed < 0 ? undefined : then(() => onOpen({ kind: 'computed', index: computed }, anchor))}
          onLabels={then(onLabels)}
        />
      </PanelBody>
    </Panel>
  );
}
