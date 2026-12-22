import { useState, type ReactNode } from 'react';

import type { BuilderDef } from '../../api/builder';
import { Icon } from '../../components/icons';
import { moveMenuFocus } from '../../components/menuFocus';
import { t } from '../../i18n';
import { useBuilderEnv } from './BuilderContext';
import { BuilderIcon } from './builderIcons';
import { applyColumnAction, columnActions, type ColumnAction, type ShelfColumn } from './columnActions';
import { fnWord } from './MeasurePanels';
import { Panel, PanelBody } from './Panel';
import type { OpenPanel, PanelState } from './panelState';
import { isComputedRef, sameRef } from './refs';
import { displayName } from './labels';
import type { ShelfItem } from './shelfModel';
import { Id, NameView, typeWord } from './ui';

/** Where the question already has this very choice, or -1. A condition may repeat, so it never counts. */
export function chosenAt(def: BuilderDef, column: ShelfColumn, action: ColumnAction): number {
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

/** The editor of a choice the question already has, so pressing it again changes it instead of adding a twin. */
export function chosenEditor(def: BuilderDef, column: ShelfColumn, action: ColumnAction): PanelState | null {
  const index = chosenAt(def, column, action);
  const measure = def.measures[index];
  const breakdown = def.breakdowns[index];
  const sort = def.sort[index];
  if (action.zone === 'measure') return measure ? { kind: 'measure', index, draft: measure, join: null } : null;
  if (action.zone === 'breakdown') return breakdown ? { kind: 'break', index, draft: breakdown, join: null } : null;
  return action.zone === 'sort' && sort ? { kind: 'sort', index, draft: sort } : null;
}

const WORD = { breakdown: 'shelf.split', condition: 'shelf.filter', sort: 'shelf.sort' } as const;

export function actionWord(action: ColumnAction): string {
  return action.zone === 'measure' ? fnWord(action.fn) : t(WORD[action.zone]);
}

const ICON = { measure: 'sum', condition: 'funnel', sort: 'sort' } as const;

function ActionIcon({ zone }: { zone: ColumnAction['zone'] }) {
  return zone === 'breakdown' ? <Icon name="bars" size={14} className="text-muted" /> : <BuilderIcon name={ICON[zone]} className="text-muted" />;
}

const ROW =
  'flex min-h-field w-full items-center gap-2.5 px-3 py-1.5 text-start text-control hover:bg-panel-2 focus-visible:bg-panel-2 focus-visible:outline-offset-[-2px] max-phone:min-h-11';

interface ActionListProps {
  item: ShelfItem;
  onChoose: (action: ColumnAction) => void;
  /** Only a computed column, and only for someone who may write its expression. */
  onEdit?: (() => void) | undefined;
}

/** Each thing the column can do, named with the column, so a line reads as a whole sentence. */
export function ColumnActionList({ item, onChoose, onEdit }: ActionListProps) {
  const { def, schema } = useBuilderEnv();
  const name = item.label ?? item.name;
  return (
    <div role="menu" aria-label={name} onKeyDown={moveMenuFocus}>
      {columnActions(def, schema, item.column).map((action, index) => {
        const chosen = chosenAt(def, item.column, action) >= 0;
        return (
          <button
            key={action.zone === 'measure' ? action.fn : action.zone}
            type="button"
            role="menuitem"
            data-first={index === 0 ? true : undefined}
            onClick={() => onChoose(action)}
            className={ROW}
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
          <Icon name="edit" size={16} className="text-muted" />
          {t('shelf.edit_computed')}
        </button>
      )}
    </div>
  );
}

export function ColumnTitle({ item }: { item: ShelfItem }): ReactNode {
  return (
    <>
      {isComputedRef(item.column.ref) ? <Id>{item.name}</Id> : <NameView name={displayName(item.label, item.name)} />}
      <span className="ms-2 text-label font-normal text-muted">{typeWord(item.info)}</span>
    </>
  );
}

/** What a chosen action does: the question changes at once, or an editor opens at `anchor`. */
export function useColumnChoice(onOpen: OpenPanel) {
  const env = useBuilderEnv();
  return {
    choose(item: ShelfItem, action: ColumnAction, anchor: HTMLElement) {
      const editor = chosenEditor(env.def, item.column, action);
      if (editor) {
        onOpen(editor, anchor);
        return;
      }
      const result = applyColumnAction(env.def, env.schema, item.column, action);
      if ('open' in result) onOpen(result.open, anchor);
      else env.onDef?.(result.def);
    },
    /** The editor of a computed column, or nothing when the column is not one the person may edit. */
    editor(item: ShelfItem, anchor: HTMLElement): (() => void) | undefined {
      const { ref } = item.column;
      if (env.limited || !isComputedRef(ref)) return undefined;
      const index = env.def.computed.findIndex((c) => c.name === ref.computed);
      return () => onOpen({ kind: 'computed', index }, anchor);
    },
  };
}

export interface OpenColumn {
  item: ShelfItem;
  anchor: HTMLElement;
}

/** The menu of the pressed column, beside it. A second press on the column closes it. */
export function useColumnMenu(onOpen: OpenPanel) {
  const [open, setOpen] = useState<OpenColumn | null>(null);
  const choice = useColumnChoice(onOpen);
  const press = (item: ShelfItem, anchor: HTMLElement) =>
    setOpen((current) => (current?.item.key === item.key ? null : { item, anchor }));
  const close = () => setOpen(null);
  let menu: ReactNode = null;
  if (open) {
    const edit = choice.editor(open.item, open.anchor);
    menu = (
      <Panel key={open.item.key} title={<ColumnTitle item={open.item} />} anchor={open.anchor} onClose={close}>
        <PanelBody>
          <ColumnActionList
            item={open.item}
            onChoose={(action) => {
              close();
              choice.choose(open.item, action, open.anchor);
            }}
            onEdit={edit && (() => { close(); edit(); })}
          />
        </PanelBody>
      </Panel>
    );
  }
  return { openKey: open?.item.key ?? null, press, menu };
}
