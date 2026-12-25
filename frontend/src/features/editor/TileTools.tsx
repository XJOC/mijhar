/* What is done to a card where the edit page's plan has it: moved to another tab, or deleted. */
import type { QueryKey } from '@tanstack/react-query';
import { useId, useRef } from 'react';

import { apiSend } from '../../api/client';
import type { Tab, Widget } from '../../api/types';
import { Button } from '../../components/Button';
import { RequestError } from '../../components/form';
import { Icon } from '../../components/icons';
import { FLOATING } from '../../components/menu';
import { t } from '../../i18n';
import { useAdminMutation } from '../admin/adminQueries';
import { LockButton } from '../dashboards/Lock';
import { useMenuFollowsButton } from '../dashboards/menuPlacement';
import { cardListTitle } from './cardLabels';
import { deleteQuestion } from './deleteQuestion';

// Above the link that covers the tile, and a finger's size wherever there is one.
const TOOL =
  'relative z-1 grid size-tool shrink-0 place-items-center rounded-sm text-muted transition-colors duration-150 ease-standard hover:bg-panel-2 hover:text-ink pointer-coarse:size-11 max-phone:size-control';

// On a phone they stand beside the name and the line under it, in a row of their height.
const TOOLS = 'flex max-phone:row-span-2 max-phone:self-center';

interface MoveToTabProps {
  widget: Widget;
  tabs: readonly Tab[];
  disabled: boolean;
  onChange: (tab: Tab) => void;
}

/** The device's own list of the tabs, opened from an icon: choosing one moves the card there. */
function MoveToTab({ widget, tabs, disabled, onChange }: MoveToTabProps) {
  const label = t('tabs.card_move_label').replace('{card}', cardListTitle(widget));
  return (
    <span data-tool="" title={label} className={`${TOOL} has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent`}>
      <Icon name="moveInto" size={16} className="rtl:-scale-x-100" />
      <select
        value={widget.tab_id ?? ''}
        disabled={disabled}
        aria-label={label}
        onChange={(event) => {
          const target = tabs.find((tab) => tab.id === Number(event.target.value));
          if (target !== undefined) {
            onChange(target);
          }
        }}
        className="absolute inset-0 size-full cursor-pointer bg-panel text-ink opacity-0"
      >
        {tabs.map((tab) => (
          <option key={tab.id} value={tab.id}>
            {tab.name}
          </option>
        ))}
      </select>
    </span>
  );
}

interface DeleteCardProps {
  widget: Widget;
  /** The dashboard and what counts its cards, read again after a delete. */
  invalidate: readonly QueryKey[];
  /** Runs before they are, while the card still stands on the page. */
  onDeleted: () => void;
}

/** Asked beside its button, in a panel the tile cannot cut: what goes with the card, then the delete itself. */
function DeleteCard({ widget, invalidate, onDeleted }: DeleteCardProps) {
  const panelId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useMenuFollowsButton(button, panel);
  const remove = useAdminMutation(() => apiSend<never>('DELETE', `/admin/widgets/${String(widget.id)}`), invalidate, onDeleted);
  const label = t('widgets.delete_named').replace('{name}', cardListTitle(widget));
  return (
    <>
      <button ref={button} type="button" data-tool="" aria-label={label} title={label} aria-haspopup="dialog" popoverTarget={panelId} className={TOOL}>
        <Icon name="trash" size={16} />
      </button>
      <div
        ref={panel}
        id={panelId}
        popover="auto"
        role="dialog"
        aria-label={label}
        className={`fixed inset-auto m-0 w-76 max-w-[calc(100vw-16px)] ${FLOATING} p-4 text-start text-control text-ink`}
      >
        <p className="text-pretty">{deleteQuestion(widget.alerts, (widget.question ?? null) !== null)}</p>
        <RequestError error={remove.error} />
        <div className="mt-3 flex justify-end gap-2">
          <Button popoverTarget={panelId} popoverTargetAction="hide" disabled={remove.isPending}>
            {t('action.cancel')}
          </Button>
          <Button variant="danger" disabled={remove.isPending} onClick={() => remove.mutate(undefined)}>
            {t('build.delete_card')}
          </Button>
        </div>
      </div>
    </>
  );
}

interface TileToolsProps extends DeleteCardProps {
  /** The dashboard's tabs; empty when it has none. */
  tabs: readonly Tab[];
  /** A move is on its way, so no other starts. */
  moving: boolean;
  onMoveToTab: (tab: Tab) => void;
}

/** A card with an alert is neither moved nor deleted by a builder: its lock stands in place of both. */
export function TileTools({ widget, tabs, moving, onMoveToTab, invalidate, onDeleted }: TileToolsProps) {
  if (widget.locked === true) {
    return (
      <span data-tile-tools="" className={TOOLS}>
        <LockButton reason={t('lock.card')} label={t('lock.card_label')} className={TOOL} />
      </span>
    );
  }
  return (
    <span data-tile-tools="" className={TOOLS}>
      {/* A shared metric's card has no definition of its own to send with its new tab. */}
      {tabs.length > 0 && !widget.shared_metric && <MoveToTab widget={widget} tabs={tabs} disabled={moving} onChange={onMoveToTab} />}
      <DeleteCard widget={widget} invalidate={invalidate} onDeleted={onDeleted} />
    </span>
  );
}
