import type { ChartDataset, Plugin } from 'chart.js';
import { useCallback, useMemo, useState } from 'react';

import { FLOATING } from '../../../components/menu';
import { Amount, CurrencySign } from '../../../components/Amount';
import { t } from '../../../i18n';
import type { Marks } from '../drillContext';
import { CanvasMarks } from './CanvasMarks';
import { ChartCanvas } from './ChartCanvas';
import { chartConfig, type AxisType, type ChartTheme } from './chartConfig';
import { useChartLook } from './theme';
import { sameTip, tipLeft, type ChartTip, type OnTip } from './tooltip';
import { useSize } from './useSize';
import type { Waterfall, WaterfallStep } from './waterfall';
import { StepFigure } from './WaterfallRows';

interface Props {
  chart: Waterfall;
  label: string;
  title: string;
  rows: number;
  marks: Marks;
}

function labelText(step: WaterfallStep, slot: number, measure: (s: string) => number): string {
  if (step.tone === 'total' || step.delta === 0) {
    return step.text;
  }
  const arrow = step.delta > 0 ? '▲' : '▼';
  const label = `${arrow} ${step.text}`;
  return slot >= 50 && measure(label) <= slot - 3 ? label : arrow;
}

/** Draw bridges at the actual running balance: a negative change starts at the higher edge. */
function bridge(steps: WaterfallStep[], theme: ChartTheme, colors: string[], face: string): Plugin<AxisType> {
  return {
    id: 'waterfallBridge',
    beforeDatasetsDraw({ ctx, scales, chartArea: area }) {
      const y = scales.y;
      if (!y) {
        return;
      }
      ctx.save();
      ctx.fillStyle = theme.baseline;
      ctx.fillRect(area.left, y.getPixelForValue(0), area.width, 1);
      ctx.restore();
    },
    afterDatasetDraw(chart, { meta }) {
      const { ctx, chartArea: area, scales } = chart;
      const y = scales.y;
      if (!y || meta.type !== 'bar') {
        return;
      }
      const slot = area.width / steps.length;
      ctx.save();
      ctx.direction = 'ltr';
      ctx.font = `500 ${String(theme.fontSize)}px ${face}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      const measure = (value: string) => ctx.measureText(value).width;
      meta.data.forEach((bar, index) => {
        const step = steps[index];
        if (!step) {
          return;
        }
        const { x, width } = bar.getProps(['x', 'width'], true);
        const next = meta.data[index + 1];
        if (next) {
          ctx.fillStyle = theme.prev;
          ctx.fillRect(x + width / 2, y.getPixelForValue(step.to), next.x - x - width, 1);
        }
        const text = labelText(step, slot, measure);
        const half = Math.min(measure(text), area.width) / 2;
        const centre = Math.max(area.left + half, Math.min(area.right - half, x));
        const top = y.getPixelForValue(Math.max(step.from, step.to));
        ctx.fillStyle = colors[index] ?? theme.text;
        const lift = step.tone === 'total' && 2 * half > slot ? theme.fontSize + 3 : 0;
        ctx.fillText(text, centre, top - lift - 3, area.width);
      });
      ctx.restore();
    },
  };
}

function configFor({ chart, rows, marks }: Props, theme: ChartTheme, onTip: OnTip) {
  const { steps } = chart;
  const style = getComputedStyle(document.documentElement);
  const palette = {
    good: style.getPropertyValue('--color-up').trim(),
    bad: style.getPropertyValue('--color-down').trim(),
    total: theme.accent,
    flat: theme.text,
  };
  const labels = steps.map((step) => step.name);
  const colors = steps.map((step) => palette[step.tone]);
  const dataset: ChartDataset<'bar'> = {
    type: 'bar',
    data: steps.map((step) => [step.from, step.to]),
    backgroundColor: colors,
    hoverBackgroundColor: colors,
    borderRadius: 2,
    borderSkipped: false,
    maxBarThickness: 60,
    categoryPercentage: 1,
    barPercentage: 0.62,
  };
  const config = chartConfig({ labels, shown: labels, series: [], other: false }, 'bar', theme, onTip, rows, {
    lit: marks.litIndex,
    clickable: (index) => marks.target(index) !== null,
    pick: (index, native, canvas) => marks.pick(index, native, canvas, steps[index]?.text ?? null),
  });
  if (config.type === 'bar') {
    config.data.datasets = [dataset];
    const ticks = config.options?.scales?.x?.ticks;
    if (ticks) {
      ticks.autoSkipPadding = 6;
    }
    config.options = { ...config.options, animation: false, layout: { padding: { top: theme.fontSize * 2 + 8 } } };
    config.plugins?.push(bridge(steps, theme, colors, style.getPropertyValue('--font-figure').trim()));
  }
  return config;
}

/** Chart.js reports a pair for a floating bar. The two displayed figures keep their original decimal text. */
function Tip({ tip, step, money, hint }: { tip: ChartTip; step: WaterfallStep; money: boolean; hint: string | null }) {
  const { ref, size } = useSize<HTMLDivElement>();
  return (
    <div
      ref={ref}
      dir={document.documentElement.dir}
      aria-hidden="true"
      className={`pointer-events-none absolute z-10 flex max-w-full flex-col gap-1 ${FLOATING} px-2.75 py-2.25 text-label text-ink`}
      style={{ top: tip.y, left: tipLeft(tip, size?.width ?? 0) }}
    >
      <p className="truncate text-label-small text-muted">{step.name}</p>
      <div className="flex items-center justify-between gap-2">
        {step.tone !== 'total' && step.delta !== 0 && <span>{t(step.delta > 0 ? 'waterfall.rise' : 'waterfall.fall')}</span>}
        <StepFigure step={step} money={money} />
      </div>
      {step.tone !== 'total' && (
        <p className="flex gap-2">
          {t('waterfall.after')}
          <span dir="ltr" className="ms-auto font-figure">{money ? <Amount>{step.balance}</Amount> : step.balance}</span>
        </p>
      )}
      {hint !== null && <p className="border-t border-seam pt-1.5 text-label-small text-muted">{hint}</p>}
    </div>
  );
}

export function WaterfallPlot(props: Props) {
  const { chart, title, marks, label, rows } = props;
  const { steps, money } = chart;
  const look = useChartLook();
  const [tip, setTip] = useState<ChartTip | null>(null);
  const [active, setActive] = useState<number | null>(null);
  const onTip = useCallback((next: ChartTip | null) => setTip((prev) => sameTip(prev, next) ? prev : next), []);
  const config = useMemo(() => configFor({ chart, label, title, marks, rows }, look.theme, onTip), [chart, label, title, marks, rows, look, onTip]);
  const index = tip?.points[0]?.index ?? -1;
  const step = steps[index];
  const focused = active !== null && steps[active] !== undefined ? active : null;
  // ChartCanvas updates data and options in place. A changed balance needs new plugin overlays too.
  const key = [look.key, marks.litIndex, ...steps.map((s) => s.tone + s.text)].join('|');
  return (
    <div dir="ltr" className="relative min-h-0 flex-1" onPointerLeave={() => setTip(null)}>
      {money && <span className="absolute start-0 top-0 text-label text-muted"><CurrencySign /></span>}
      <ChartCanvas key={key} config={config} label={label} activeIndex={marks.active ? focused : undefined} />
      {marks.active && <CanvasMarks marks={marks} label={title} names={steps.map((s) => s.name)} figure={(i) => steps[i]?.text ?? null} onActive={setActive} />}
      {tip !== null && step !== undefined && <Tip tip={tip} step={step} money={money} hint={marks.hint(index)} />}
    </div>
  );
}
