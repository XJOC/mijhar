import type { ReactNode } from 'react';

import type { ColumnRef } from '../../api/builder';
import { Icon } from '../../components/icons';
import { moveMenuFocus } from '../../components/menuFocus';
import { t } from '../../i18n';
import { useBuilderEnv } from './BuilderContext';
import { BuilderIcon } from './builderIcons';
import { applyColumnAction, chosenAt, columnActions, type ColumnAction, type Zone } from './columnActions';
import { columnItem, type ColumnItem } from './columnItem';
import { fnWord } from './fnWords';
import { Panel, PanelBody } from './Panel';
import type { OpenPanel } from './panelState';
import { isComputedRef } from './refs';
import { Id, UsedMark } from './ui';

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
      {actions.map((action, index) => (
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
          {chosenAt(def, item.column, action) >= 0 && <UsedMark />}
        </button>
      ))}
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
    const result = applyColumnAction(def, schema, item.column, action);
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
