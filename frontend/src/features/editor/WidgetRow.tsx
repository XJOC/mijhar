import type { QueryKey } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';

import { apiSend } from '../../api/client';
import type { Tab, Widget } from '../../api/types';
import { Button } from '../../components/Button';
import { ConfirmAction } from '../../components/ConfirmAction';
import { inputClass } from '../../components/form';
import { Icon, type IconName } from '../../components/icons';
import { t } from '../../i18n';
import { useAdminMutation } from '../admin/adminQueries';
import { cardEditorPath } from '../dashboards/cardTools';
import { cardListTitle, cardSizeWords, cardTypeLabel } from './cardLabels';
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
  first: boolean;
  last: boolean;
  /** A move or a width change of any widget is in flight. */
  saving: boolean;
  onSave: (changes: WidgetChange[]) => void;
  onMove: (step: -1 | 1) => void;
  onMoveToTab: (tab: Tab) => void;
}

/** The glyph for a card's kind: a chart type draws its own shape, a text or heading its own. */
function glyphOf(widget: Widget): IconName {
  const kind = widget.chart_type;
  if (kind === 'text' || kind === 'heading') {
    return kind;
  }
  if (kind === 'kpi') {
    return 'kpi';
  }
  if (kind === 'table') {
    return 'table';
  }
  return kind === 'pie' || kind === 'bar' ? 'bars' : 'line';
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

function RowTitle({ widget }: { widget: Widget }) {
  return (
    <span className="flex min-w-0 flex-1 items-center gap-3">
      <Icon name={glyphOf(widget)} className="text-muted" />
      <span className="flex min-w-0 flex-col">
        <Link to={cardEditorPath(widget)} className="truncate font-medium text-accent-text">
          {cardListTitle(widget)}
        </Link>
        <span className="text-label-small text-muted">
          {t(cardTypeLabel(widget))}
          {widget.chart_type === 'heading' ? '' : `${t('list.comma')} ${cardSizeWords(widget)}`}
        </span>
      </span>
    </span>
  );
}

export function WidgetRow({ widget, tabs, invalidate, first, last, saving, onSave, onMove, onMoveToTab }: WidgetRowProps) {
  const remove = useAdminMutation(() => apiSend<never>('DELETE', `/admin/widgets/${String(widget.id)}`), invalidate);
  // The row fades out as the card leaves the list for another tab.
  const [leaving, setLeaving] = useState(false);
  const sizeable = widget.chart_type !== 'heading';

  return (
    <li className={`flex flex-wrap items-center gap-2 py-3 transition-opacity duration-150 ease-standard ${leaving ? 'opacity-0' : ''}`}>
      <RowTitle widget={widget} />
      {tabs.length > 0 && (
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
      {sizeable && (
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
      )}
      <Button aria-label={t('widgets.move_up')} title={t('widgets.move_up')} disabled={first || saving} onClick={() => onMove(-1)}>
        <Icon name="arrowUp" />
      </Button>
      <Button aria-label={t('widgets.move_down')} title={t('widgets.move_down')} disabled={last || saving} onClick={() => onMove(1)}>
        <Icon name="arrowDown" />
      </Button>
      <ConfirmAction
        label={t('action.delete')}
        question={deleteQuestion(widget.alerts)}
        pending={remove.isPending}
        error={remove.error}
        onConfirm={() => remove.mutate(undefined)}
      />
    </li>
  );
}
