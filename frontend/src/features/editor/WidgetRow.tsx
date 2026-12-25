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
import { cardEditorPath } from '../dashboards/cardTools';
import { LockButton } from '../dashboards/Lock';
import { questionPath } from '../questions/path';
import { cardGlyph, cardListTitle, cardSizeWords, cardTypeLabel } from './cardLabels';
import { deleteQuestion } from './deleteQuestion';
import { CardSizeSelects } from './SizeSelect';
import { toWidgetUpdate, type WidgetChange } from './widgetList';

interface WidgetRowProps {
  widget: Widget;
  /** The dashboard's tabs; empty when it has none. */
  tabs: readonly Tab[];
  /** The dashboard and the sidebar, refetched after a delete. */
  invalidate: readonly QueryKey[];
  /** The card reads a database the person does not use, so only its looks are theirs. */
  foreign: boolean;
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

const TAG = 'ms-2 inline-flex h-5.5 items-center gap-1.5 rounded-xs border border-seam-strong px-2 align-middle text-label-small text-muted';

/**
 * What a builder should know of a card before opening it: it shows a saved question, its alert locks it, or its
 * database is not theirs.
 */
function RowTags({ widget, foreign }: { widget: Widget; foreign: boolean }) {
  if (widget.shared_metric) return <span className={TAG}>{t('cardSafety.metric')}</span>;
  const saved = (widget.question ?? null) !== null;
  const held = widget.locked === true || foreign;
  return (
    <>
      {saved && (
        <span className={TAG}>
          <Icon name="bookmark" size={14} />
          {t('question.saved')}
        </span>
      )}
      {held && (
        <span className={TAG}>
          {widget.locked === true && <Icon name="lock" size={14} />}
          {widget.locked === true ? t('lock.has_alert') : t('build.other_database')}
        </span>
      )}
    </>
  );
}

/**
 * The card's name, leading to where it is changed: the card editor, or the page of the saved question it shows. A
 * locked card, or a question they may not open, is a name alone.
 */
function RowName({ widget }: { widget: Widget }) {
  const asked = widget.question ?? null;
  const to = asked !== null ? (asked.open ? questionPath(asked.id) : null) : widget.locked === true ? null : cardEditorPath(widget);
  if (widget.shared_metric || to === null) {
    return <span className="truncate font-medium text-ink">{cardListTitle(widget)}</span>;
  }
  return (
    <Link to={to} className="truncate font-medium text-accent-text max-phone:py-2">
      {cardListTitle(widget)}
    </Link>
  );
}

function RowTitle({ widget, foreign }: { widget: Widget; foreign: boolean }) {
  return (
    // The controls go to a line of their own before they squeeze the name away.
    <span className="flex min-w-0 flex-[1_1_15rem] items-center gap-3 max-phone:basis-full">
      <Icon name={cardGlyph(widget)} className="text-muted" />
      <span className="flex min-w-0 flex-col">
        <RowName widget={widget} />
        <span className="text-label-small text-muted">
          {t(cardTypeLabel(widget))}
          {widget.chart_type === 'heading' ? '' : `${t('list.comma')} ${cardSizeWords(widget)}`}
          <RowTags widget={widget} foreign={foreign} />
        </span>
      </span>
    </span>
  );
}

function CardSizes({ widget, saving, onSave }: { widget: Widget; saving: boolean; onSave: (changes: WidgetChange[]) => void }) {
  return (
    <CardSizeSelects
      width={widget.width}
      height={widget.height}
      disabled={saving}
      onChange={(change) => onSave([{ id: widget.id, body: toWidgetUpdate(widget, change) }])}
    />
  );
}

export function WidgetRow({ widget, tabs, invalidate, foreign, first, last, saving, movable, onSave, onMove, onMoveToTab }: WidgetRowProps) {
  const remove = useAdminMutation(() => apiSend<never>('DELETE', `/admin/widgets/${String(widget.id)}`), invalidate);
  // The row fades out as the card leaves the list for another tab.
  const [leaving, setLeaving] = useState(false);
  // A card with an alert is neither changed nor deleted by a builder: its lock takes those controls' place.
  const locked = widget.locked === true;
  // These actions PUT the entire definition. A placement has no editable query to send.
  const writable = !locked && !widget.shared_metric;
  const sizeable = widget.chart_type !== 'heading' && writable;

  return (
    <li className={`flex flex-wrap items-center gap-2 py-3 transition-opacity duration-150 ease-standard ${leaving ? 'opacity-0' : ''}`}>
      <RowTitle widget={widget} foreign={foreign} />
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {tabs.length > 0 && writable && (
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
        {movable && writable && (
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
            question={deleteQuestion(widget.alerts, (widget.question ?? null) !== null)}
            pending={remove.isPending}
            error={remove.error}
            onConfirm={() => remove.mutate(undefined)}
          />
        )}
      </div>
    </li>
  );
}
