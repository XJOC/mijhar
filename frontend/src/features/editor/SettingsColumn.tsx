import type { KeyboardEvent, ReactNode } from 'react';

import type { DashboardFilter, FilterValues, QueryResult } from '../../api/types';
import { t, type MessageKey } from '../../i18n';
import { FilterField } from '../dashboards/FilterField';
import { ColumnsGroup } from './ColumnsGroup';
import { HEIGHT_LABEL } from './layoutInput';
import { Segmented } from './Segmented';
import { TypeTiles } from './TypeTiles';
import { withType, type WidgetForm } from './widgetInput';
import { HEIGHTS, WIDTHS } from './widgetList';

interface SettingsColumnProps {
  form: WidgetForm;
  onForm: (form: WidgetForm) => void;
  isNew: boolean;
  /** The last successful preview; null before one ran. */
  result: QueryResult | null;
  filters: readonly DashboardFilter[];
  values: FilterValues;
  onValues: (values: FilterValues) => void;
  onRun: () => void;
}

/** One group of the column under a 13px ink-2 heading, with a seam below. */
function SettingsGroup({ title, children }: { title: MessageKey; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2 border-b border-seam px-4 pt-2.5 pb-3 last:border-b-0">
      <h2 className="text-label font-medium text-ink-2">{t(title)}</h2>
      {children}
    </section>
  );
}

/**
 * The dashboard's own filter chips, holding trial values for the preview.
 * Enter runs the preview instead of saving the card.
 */
function PreviewFilters({ filters, values, onValues, onRun }: Pick<SettingsColumnProps, 'filters' | 'values' | 'onValues' | 'onRun'>) {
  function runOnEnter(event: KeyboardEvent) {
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
      event.preventDefault();
      onRun();
    }
  }
  return (
    <SettingsGroup title="editor.filter_values">
      <div onKeyDown={runOnEnter} className="flex flex-wrap gap-1.5">
        {filters.map((filter) => (
          <FilterField
            key={filter.name}
            filter={filter}
            value={values[filter.name] ?? []}
            onChange={(value) => onValues({ ...values, [filter.name]: value })}
          />
        ))}
      </div>
      <p className="text-label-small text-muted">{t('editor.filter_values_hint')}</p>
    </SettingsGroup>
  );
}

/** The fixed column at inline-start: type, columns, size, and trial filter values. */
export function SettingsColumn({ form, onForm, isNew, result, filters, values, onValues, onRun }: SettingsColumnProps) {
  return (
    <aside
      aria-label={t('editor.settings')}
      className="overflow-auto border-e border-seam bg-panel max-phone:order-3 max-phone:overflow-visible max-phone:border-y max-phone:border-e-0"
    >
      <SettingsGroup title="widgets.chart_type">
        <TypeTiles value={form.chart_type} onChange={(type) => onForm(withType(form, type, isNew))} />
      </SettingsGroup>
      <ColumnsGroup
        type={form.chart_type}
        visual={form.visual_config}
        result={result}
        onVisual={(visual_config) => onForm({ ...form, visual_config })}
      />
      <SettingsGroup title="editor.size">
        <Segmented
          label={t('widgets.width')}
          value={form.width}
          options={WIDTHS}
          optionLabel={String}
          optionName={(width) => t('editor.width_of').replace('{count}', String(width))}
          onChange={(width) => onForm({ ...form, width })}
        />
        <Segmented
          label={t('widgets.height')}
          value={form.height}
          options={HEIGHTS}
          optionLabel={(height) => t(HEIGHT_LABEL[height] ?? 'widgets.height_medium')}
          onChange={(height) => onForm({ ...form, height })}
        />
      </SettingsGroup>
      {filters.length > 0 && <PreviewFilters filters={filters} values={values} onValues={onValues} onRun={onRun} />}
    </aside>
  );
}
