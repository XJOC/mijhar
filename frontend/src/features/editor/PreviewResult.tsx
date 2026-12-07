import type { QueryResult } from '../../api/types';
import { DataTable } from '../../components/DataTable';
import { t } from '../../i18n';
import { KpiCard } from '../dashboards/charts/KpiCard';
import { ResultChart } from '../dashboards/charts/ResultChart';
import type { WidgetForm } from './widgetInput';

interface PreviewResultProps {
  result: QueryResult;
  form: WidgetForm;
}

/** The result drawn the way the viewer will see the widget, with its current type and axes. */
export function PreviewResult({ result, form }: PreviewResultProps) {
  const type = form.chart_type;
  if (type === 'table') {
    // The table states a cut result in its own footer.
    return <DataTable result={result} money={form.visual_config.money} />;
  }
  return (
    <div className="flex flex-col gap-2">
      {type === 'kpi' ? (
        <KpiCard result={result} money={form.visual_config.money} />
      ) : (
        <ResultChart result={result} visual={form.visual_config} type={type} label={form.title} />
      )}
      {result.truncated && <p className="text-label-small text-down">{t('table.truncated')}</p>}
    </div>
  );
}
