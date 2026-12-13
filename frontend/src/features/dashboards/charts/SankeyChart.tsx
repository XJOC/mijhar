import { useMemo, useSyncExternalStore } from 'react';

import type { QueryResult, VisualConfig } from '../../../api/types';
import { EmptyState } from '../../../components/EmptyState';
import { t } from '../../../i18n';
import { fill } from '../drill';
import { computeSankey, sankeyText, type Sankey } from './sankey';
import { layoutSankey } from './sankeyLayout';
import { SankeyList } from './SankeyList';
import { SankeyPlot } from './SankeyPlot';
import { useSize } from './useSize';

const PHONE = '(max-width: 760px)';

function subscribe(notify: () => void) {
  const media = window.matchMedia(PHONE);
  media.addEventListener('change', notify);
  return () => media.removeEventListener('change', notify);
}

interface BodyProps {
  chart: Sankey;
  title: string;
  rows: number;
  source: string | null;
}

function Body({ chart, title, rows, source }: BodyProps) {
  const { size, ref } = useSize<HTMLDivElement>();
  const phone = useSyncExternalStore(subscribe, () => window.matchMedia(PHONE).matches, () => false);
  const layout = useMemo(() => size && layoutSankey(chart, size, rows, phone), [chart, size, rows, phone]);
  const summary = sankeyText(chart, title);
  return (
    <div ref={ref} className="relative flex min-h-0 min-w-0 flex-1 flex-col">
      {size && (layout
        ? <SankeyPlot layout={layout} summary={summary} money={chart.money} source={source} size={size} />
        : <SankeyList chart={chart} summary={summary} size={size} />)}
    </div>
  );
}

interface SankeyProps {
  result: QueryResult;
  visual: VisualConfig;
  title: string;
  rows: number;
}

export function SankeyChart({ result, visual, title, rows }: SankeyProps) {
  const computed = useMemo(() => computeSankey(result, visual), [result, visual]);
  if (computed.ok) return <Body chart={computed.chart} title={title} rows={rows} source={visual.x} />;
  if (computed.problem === 'empty') return <EmptyState message={t('sankey.empty')} />;
  const message = computed.problem === 'cycle'
    ? fill(t('sankey.cycle'), { name: computed.name })
    : t(`sankey.${computed.problem}`);
  return <p role="alert" className="py-4 text-control text-pretty text-ink-2">{message}</p>;
}
