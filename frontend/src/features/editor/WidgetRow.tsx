import type { QueryKey } from '@tanstack/react-query';
import { useId } from 'react';
import { Link } from 'react-router';

import { apiSend } from '../../api/client';
import type { Widget } from '../../api/types';
import { Button } from '../../components/Button';
import { Icon } from '../../components/icons';
import { ConfirmAction } from '../../components/ConfirmAction';
import { inputClass } from '../../components/form';
import { t } from '../../i18n';
import { useAdminMutation } from '../admin/adminQueries';
import { CHART_TYPE_LABEL } from './chartTypes';
import { toWidgetUpdate, WIDTHS, type WidgetChange } from './widgetList';

interface WidgetRowProps {
  widget: Widget;
  /** The dashboard and the sidebar, refetched after a delete. */
  invalidate: readonly QueryKey[];
  first: boolean;
  last: boolean;
  /** A move or a width change of any widget is in flight. */
  saving: boolean;
  onSave: (changes: WidgetChange[]) => void;
  onMove: (step: -1 | 1) => void;
}

export function WidgetRow({ widget, invalidate, first, last, saving, onSave, onMove }: WidgetRowProps) {
  const widthId = useId();
  const remove = useAdminMutation(() => apiSend<never>('DELETE', `/admin/widgets/${String(widget.id)}`), invalidate);

  return (
    <li className="flex flex-wrap items-center gap-2 py-3">
      <span className="flex flex-1 flex-col">
        <Link
          to={`/admin/widgets/${String(widget.id)}?dashboard=${String(widget.dashboard_id)}`}
          className="font-medium text-accent-text"
        >
          {widget.title}
        </Link>
        <span className="text-label-small text-muted">{t(CHART_TYPE_LABEL[widget.chart_type])}</span>
      </span>
      <label htmlFor={widthId} className="text-control">
        {t('widgets.width')}
      </label>
      <div className="w-16">
        <select
          id={widthId}
          value={widget.width}
          disabled={saving}
          onChange={(event) => onSave([{ id: widget.id, body: toWidgetUpdate(widget, { width: Number(event.target.value) }) }])}
          className={`${inputClass} tabular-nums`}
        >
          {WIDTHS.map((width) => (
            <option key={width} value={width}>
              {width}
            </option>
          ))}
        </select>
      </div>
      <Button aria-label={t('widgets.move_up')} title={t('widgets.move_up')} disabled={first || saving} onClick={() => onMove(-1)}>
        <Icon name="arrowUp" />
      </Button>
      <Button aria-label={t('widgets.move_down')} title={t('widgets.move_down')} disabled={last || saving} onClick={() => onMove(1)}>
        <Icon name="arrowDown" />
      </Button>
      <ConfirmAction
        label={t('action.delete')}
        question={t('widgets.delete_question')}
        pending={remove.isPending}
        error={remove.error}
        onConfirm={() => remove.mutate(undefined)}
      />
    </li>
  );
}
