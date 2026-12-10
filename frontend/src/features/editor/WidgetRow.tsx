import type { QueryKey } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';

import { apiSend } from '../../api/client';
import type { Tab, Widget } from '../../api/types';
import { Button, buttonClass } from '../../components/Button';
import { ConfirmAction } from '../../components/ConfirmAction';
import { inputClass } from '../../components/form';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { useAdminMutation } from '../admin/adminQueries';
import { isTextCard } from '../dashboards/cardKind';
import { cardEditorPath } from '../dashboards/cardTools';
import { LockButton } from '../dashboards/Lock';
import { cardGlyph, cardListTitle, cardSizeWords, cardTypeLabel } from './cardLabels';
import { deleteQuestion } from './deleteQuestion';
import { HEIGHT_LABEL } from './layoutInput';
import { SizeSelect } from './SizeSelect';
import { HEIGHTS, toWidgetUpdate, WIDTHS, type WidgetChange } from './widgetList';

interface WidgetRowProps {
  widget: Widget;
  /** The dashboard's tabs; empty when it has none. */
  tabs: readonly Tab[];
  /** The dashboard and the sidebar, refetched after a delete. */
  invalidate: readonly QueryKey[];
  /** A builder is told which cards hold a query the admin wrote. */
  admin: boolean;
  first: boolean;
  last: boolean;
  /** A move or a width change of any widget is in flight. */
  saving: boolean;
  /** The list's order is the board's, so a card can be moved up and down. Not so on an arranged tab. */
  movable: boolean;
  onSave: (changes: WidgetChange[]) => void;
  onMove: (step: -1 | 1) => void;
  onMoveToTab: (tab: Tab) => void;
}

/** Moves the card to another tab, by choosing it here. */
function TabSelect({ widget, tabs, disabled, onChange }: { widget: Widget; tabs: readonly Tab[]; disabled: boolean; onChange: (tab: Tab) => void }) {
  const title = cardListTitle(widget);
  return (
    <label className="flex items-center gap-2 text-label text-ink-2">
      {t('tabs.card_tab')}
      <select
        value={widget.tab_id ?? ''}
        disabled={disabled}
        aria-label={t('tabs.card_move_label').replace('{card}', title)}
        onChange={(event) => {
          const target = tabs.find((tab) => tab.id === Number(event.target.value));
          if (target !== undefined) {
            onChange(target);
          }
        }}
        className={`${inputClass} w-auto max-w-[17ch] text-ellipsis`}
      >
        {tabs.map((tab) => (
          <option key={tab.id} value={tab.id}>
            {tab.name}
          </option>
        ))}
      </select>
    </label>
  );
}

/** What a builder should know of a card before opening it: its alert locks it, or its query is the admin's. */
function RowTags({ widget, admin }: { widget: Widget; admin: boolean }) {
  const written = !admin && widget.builder === null && !isTextCard(widget);
  if (widget.locked !== true && !written) {
    return null;
  }
  return (
    <span className="ms-2 inline-flex h-5.5 items-center gap-1.5 rounded-sm border border-seam-strong px-2 align-middle text-label-small text-muted">
      {widget.locked === true && <Icon name="lock" size={12} />}
      {widget.locked === true ? t('lock.has_alert') : t('build.admin_query')}
    </span>
  );
}

function RowTitle({ widget, admin }: { widget: Widget; admin: boolean }) {
  return (
    // A line of its own on phones, where the row's controls would squeeze the name away.
    <span className="flex min-w-0 flex-1 items-center gap-3 max-phone:basis-full">
      <Icon name={cardGlyph(widget)} className="text-muted" />
      <span className="flex min-w-0 flex-col">
        {widget.locked === true ? (
          <span className="truncate font-medium text-ink">{cardListTitle(widget)}</span>
        ) : (
          <Link to={cardEditorPath(widget)} className="truncate font-medium text-accent-text">
            {cardListTitle(widget)}
          </Link>
        )}
        <span className="text-label-small text-muted">
          {t(cardTypeLabel(widget))}
          {widget.chart_type === 'heading' ? '' : `${t('list.comma')} ${cardSizeWords(widget)}`}
          <RowTags widget={widget} admin={admin} />
        </span>
      </span>
    </span>
  );
}

function CardSizes({ widget, saving, onSave }: { widget: Widget; saving: boolean; onSave: (changes: WidgetChange[]) => void }) {
  return (
    <>
      <SizeSelect
        label={t('widgets.width')}
        value={widget.width}
        options={WIDTHS}
        disabled={saving}
        onChange={(width) => onSave([{ id: widget.id, body: toWidgetUpdate(widget, { width }) }])}
      />
      <SizeSelect
        label={t('widgets.height')}
        value={widget.height}
        options={HEIGHTS}
        optionLabel={(height) => t(HEIGHT_LABEL[height] ?? 'widgets.height_medium')}
        disabled={saving}
        onChange={(height) => onSave([{ id: widget.id, body: toWidgetUpdate(widget, { height }) }])}
      />
    </>
  );
}

export function WidgetRow({ widget, tabs, invalidate, admin, first, last, saving, movable, onSave, onMove, onMoveToTab }: WidgetRowProps) {
  const remove = useAdminMutation(() => apiSend<never>('DELETE', `/admin/widgets/${String(widget.id)}`), invalidate);
  // The row fades out as the card leaves the list for another tab.
  const [leaving, setLeaving] = useState(false);
  // A card with an alert is neither changed nor deleted by a builder: its lock takes those controls' place.
  const locked = widget.locked === true;
  const sizeable = widget.chart_type !== 'heading' && !locked;

  return (
    <li className={`flex flex-wrap items-center gap-2 py-3 transition-opacity duration-150 ease-standard ${leaving ? 'opacity-0' : ''}`}>
      <RowTitle widget={widget} admin={admin} />
      {tabs.length > 0 && !locked && (
        <TabSelect
          widget={widget}
          tabs={tabs}
          disabled={saving}
          onChange={(tab) => {
            setLeaving(true);
            onMoveToTab(tab);
          }}
        />
      )}
      {sizeable && <CardSizes widget={widget} saving={saving} onSave={onSave} />}
      {movable && (
        <>
          <Button aria-label={t('widgets.move_up')} title={t('widgets.move_up')} disabled={first || saving} onClick={() => onMove(-1)}>
            <Icon name="arrowUp" />
          </Button>
          <Button aria-label={t('widgets.move_down')} title={t('widgets.move_down')} disabled={last || saving} onClick={() => onMove(1)}>
            <Icon name="arrowDown" />
          </Button>
        </>
      )}
      {locked ? (
        <LockButton reason={t('lock.card')} label={t('lock.card_label')} className={`${buttonClass()} text-muted`} />
      ) : (
        <ConfirmAction
          label={t('action.delete')}
          question={deleteQuestion(widget.alerts)}
          pending={remove.isPending}
          error={remove.error}
          onConfirm={() => remove.mutate(undefined)}
        />
      )}
    </li>
  );
}
