import type { ReactNode } from 'react';

import type { DashboardFilter, QueryResult } from '../../api/types';
import { t, type MessageKey } from '../../i18n';
import { ChartSettings } from './ChartSettings';
import { FilterValueInput } from './FilterValueInput';
import { HEIGHT_LABEL } from './layoutInput';
import type { ValueTexts } from './previewInput';
import { SizeSelect } from './SizeSelect';
import type { WidgetForm } from './widgetInput';
import { HEIGHTS, WIDTHS } from './widgetList';

interface SettingsColumnProps {
  form: WidgetForm;
  onForm: (form: WidgetForm) => void;
  /** The last successful preview; null before one ran. */
  result: QueryResult | null;
  filters: readonly DashboardFilter[];
  values: ValueTexts;
  onValues: (values: ValueTexts) => void;
  onRun: () => void;
}

/** One group of the column, under a 13px ink-2 heading, a seam below it. */
export function SettingsGroup({ title, children }: { title?: MessageKey; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2 border-b border-seam px-4 pt-2.5 pb-3 last:border-b-0">
      {title !== undefined && <h2 className="text-label font-medium text-ink-2">{t(title)}</h2>}
      {children}
    </section>
  );
}

/** The fixed column at inline-start: type, columns, size and trial filter values. */
export function SettingsColumn({ form, onForm, result, filters, values, onValues, onRun }: SettingsColumnProps) {
  return (
    <aside
      aria-label={t('editor.settings')}
      className="overflow-auto border-e border-seam bg-panel max-phone:order-3 max-phone:overflow-visible max-phone:border-e-0 max-phone:border-y"
    >
      <SettingsGroup>
        <ChartSettings
          type={form.chart_type}
          visual={form.visual_config}
          result={result}
          onType={(chart_type) => onForm({ ...form, chart_type })}
          onVisual={(visual_config) => onForm({ ...form, visual_config })}
        />
      </SettingsGroup>
      <SettingsGroup>
        <SizeSelect label={t('widgets.width')} value={form.width} options={WIDTHS} disabled={false} onChange={(width) => onForm({ ...form, width })} />
        <SizeSelect
          label={t('widgets.height')}
          value={form.height}
          options={HEIGHTS}
          optionLabel={(height) => t(HEIGHT_LABEL[height] ?? 'widgets.height_medium')}
          disabled={false}
          onChange={(height) => onForm({ ...form, height })}
        />
      </SettingsGroup>
      {filters.length > 0 && (
        <SettingsGroup>
          {filters.map((filter) => (
            <FilterValueInput
              key={filter.name}
              filter={filter}
              text={values[filter.name] ?? ''}
              onChange={(text) => onValues({ ...values, [filter.name]: text })}
              onEnter={onRun}
            />
          ))}
          <p className="text-label-small text-muted">{t('preview.values_hint')}</p>
        </SettingsGroup>
      )}
    </aside>
  );
}
