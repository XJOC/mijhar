import type { ChartType, QueryResult, VisualConfig } from '../../api/types';
import { computeCombo } from '../dashboards/charts/combo';
import { computeFunnel } from '../dashboards/charts/funnel';
import { computeGauge } from '../dashboards/charts/gauge';
import { computeHBar } from '../dashboards/charts/hbar';
import { computeKpiSeries } from '../dashboards/charts/kpiSeries';
import { computeProgress } from '../dashboards/charts/progress';
import { comboText, funnelText, gaugeText, hbarText, kpiSeriesText, progressText } from '../dashboards/charts/readerText';

/** What the editor shows under "لقارئ الشاشة". */
export type ReaderPreview = { kind: 'sentence'; text: string } | { kind: 'unavailable' } | { kind: 'none' };

const SENTENCE = (text: string): ReaderPreview => ({ kind: 'sentence', text });
const UNAVAILABLE: ReaderPreview = { kind: 'unavailable' };

function sentence(type: ChartType, title: string, result: QueryResult, visual: VisualConfig): ReaderPreview {
  switch (type) {
    case 'kpi': {
      const computed = computeKpiSeries(result, visual);
      return computed.ok ? SENTENCE(kpiSeriesText(title, computed.series, visual.better ?? 'up')) : UNAVAILABLE;
    }
    case 'progress': {
      const computed = computeProgress(result, visual);
      return computed.ok ? SENTENCE(progressText(title, computed.progress)) : UNAVAILABLE;
    }
    case 'gauge': {
      const computed = computeGauge(result, visual);
      return computed.ok ? SENTENCE(gaugeText(title, computed.gauge)) : UNAVAILABLE;
    }
    case 'hbar': {
      const computed = computeHBar(result, visual);
      return computed.ok ? SENTENCE(hbarText(title, computed.hbar)) : UNAVAILABLE;
    }
    case 'combo': {
      const computed = computeCombo(result, visual);
      return computed.ok ? SENTENCE(comboText(computed.combo)) : UNAVAILABLE;
    }
    case 'funnel': {
      const computed = computeFunnel(result, visual);
      return computed.ok ? SENTENCE(funnelText(computed.funnel)) : UNAVAILABLE;
    }
    default:
      return UNAVAILABLE;
  }
}

/** The types that draw on SVG or canvas give readers a sentence; the older ones only their title. */
function givesSentence(type: ChartType, visual: VisualConfig): boolean {
  return type === 'kpi' ? visual.kpi_mode === 'series' : ['progress', 'gauge', 'hbar', 'combo', 'funnel'].includes(type);
}

/**
 * The sentence the card gives assistive technology, written from the last
 * preview's result, so admins see what a screen-reader user hears (charts.md,
 * "Card editor"). Before a run, or when the settings do not fit the result,
 * there is none yet.
 */
export function readerPreview(type: ChartType, title: string, result: QueryResult | null, visual: VisualConfig): ReaderPreview {
  if (!givesSentence(type, visual)) {
    return { kind: 'none' };
  }
  return result === null ? UNAVAILABLE : sentence(type, title, result, visual);
}
