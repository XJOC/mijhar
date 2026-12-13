import { useMemo } from 'react';

import type { QueryResult, VisualConfig } from '../../../api/types';
import { EmptyState } from '../../../components/EmptyState';
import { t } from '../../../i18n';
import { fill } from '../drill';
import { useMarks } from '../drillContext';
import { formatNumber } from './format';
import { useSize } from './useSize';
import { computeWaterfall, waterfallText, type Waterfall } from './waterfall';
import { WaterfallPlot } from './WaterfallPlot';
import { WaterfallRows } from './WaterfallRows';

interface Props {
  result: QueryResult;
  visual: VisualConfig;
  title: string;
  rows: number;
}

function Legend({ down }: { down: boolean }) {
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 text-label text-ink-2 max-phone:hidden">
      <span className="flex items-center gap-1.5">
        <span className="size-2 rounded-hair bg-series-1" />
        {t('waterfall.total')}
      </span>
      <span className={`flex items-center gap-1.5 ${down ? 'text-down' : 'text-up'}`}>
        <span aria-hidden="true">▲</span>{t(down ? 'waterfall.rise_bad' : 'waterfall.rise')}
      </span>
      <span className={`flex items-center gap-1.5 ${down ? 'text-up' : 'text-down'}`}>
        <span aria-hidden="true">▼</span>{t(down ? 'waterfall.fall_good' : 'waterfall.fall')}
      </span>
    </div>
  );
}

function Body({ chart, title, visual, rows, narrow }: Omit<Props, 'result'> & { chart: Waterfall; narrow: boolean }) {
  // Folded changes may come from anywhere in the result. Only real visible steps map to filter values.
  const categories = useMemo(() => ({
    columns: [visual.x ?? ''],
    rows: chart.steps.map((step) => [step.category]),
    truncated: false,
  }), [chart, visual.x]);
  const marks = useMarks(categories, visual.x);
  const label = waterfallText(title, chart);
  return narrow ? (
    <WaterfallRows chart={chart} label={label} marks={marks} />
  ) : (
    <WaterfallPlot chart={chart} label={label} title={title} rows={rows} marks={marks} />
  );
}

export function WaterfallChart({ result, visual, title, rows }: Props) {
  const { ref, size } = useSize<HTMLDivElement>();
  const narrow = size === null || size.width < 420;
  const limit = narrow && size !== null ? Math.floor(size.height / 22) : 24;
  const computed = useMemo(() => computeWaterfall(result, visual, limit), [result, visual, limit]);
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
      {computed.ok && rows > 1 && <Legend down={visual.better === 'down'} />}
      <div ref={ref} className="flex min-h-0 min-w-0 flex-1 flex-col">
        {computed.ok ? (
          <Body chart={computed.waterfall} title={title} visual={visual} rows={rows} narrow={narrow} />
        ) : computed.problem === 'empty' ? (
          <EmptyState message={t('waterfall.empty')} />
        ) : (
          <p role="alert" className="py-4 text-control text-ink-2">{t(computed.problem === 'cut' ? 'waterfall.cut' : 'waterfall.value')}</p>
        )}
      </div>
      {computed.ok && rows > 1 && computed.waterfall.folded > 0 && (
        <p className="text-label-small text-muted">{fill(t('waterfall.note'), { count: formatNumber(computed.waterfall.folded) })}</p>
      )}
    </div>
  );
}
