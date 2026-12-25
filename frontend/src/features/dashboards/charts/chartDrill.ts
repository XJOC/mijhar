import type { ActiveElement, Chart, ChartEvent, Element } from 'chart.js';

/** What a Chart.js plot needs to know about its marks: no knowledge of filters. */
export interface ChartDrill {
  clickable: (index: number) => boolean;
  /** `native` is the browser event of the click, which tells touch from mouse. */
  pick: (index: number, native: Event | null, canvas: HTMLCanvasElement) => void;
  /** The label kept at full strength; the rest dim. Null when the filter holds none of this card's values. */
  lit: number | null;
  /** The series of a split chart, whose marks count each label's series in turn: label times this, plus the series. */
  series?: number;
}

/** How far the pointer is from a drawn element: beside it, then above or below it. */
function distance(element: Element, x: number, y: number): [number, number] {
  const box = element.getProps(['x', 'y', 'base', 'width'] as never[], true) as { x: number; y: number; base?: number; width?: number };
  const [top, bottom] = [Math.min(box.y, box.base ?? box.y), Math.max(box.y, box.base ?? box.y)];
  return [Math.max(0, Math.abs(x - box.x) - (box.width ?? 0) / 2), Math.max(0, top - y, y - bottom)];
}

/** The series at the pointer among those drawn at its label: the column beside it, the part of the pile or the line nearest to it. */
function nearestSeries(hits: readonly ActiveElement[], chart: Chart, x: number, y: number): number | null {
  const drawn = hits
    .filter(({ datasetIndex, index }) => (chart.data.datasets[datasetIndex]?.data[index] ?? null) !== null)
    .map(({ datasetIndex, element }) => ({ datasetIndex, away: distance(element, x, y) }))
    .sort((a, b) => a.away[0] - b.away[0] || a.away[1] - b.away[1]);
  return drawn[0]?.datasetIndex ?? null;
}

/**
 * The category under the pointer. A column's whole slot answers to a click
 * (the nearest x, wherever the pointer is vertically); a slice must be hit.
 */
function indexAt(chart: Chart, event: ChartEvent, pie: boolean, series: number | undefined): number | null {
  if (event.native === null) {
    return null;
  }
  const hits = chart.getElementsAtEventForMode(event.native, pie ? 'nearest' : 'index', { intersect: pie }, false);
  const index = hits[0]?.index ?? null;
  if (series === undefined || index === null) {
    return index;
  }
  const at = nearestSeries(hits, chart, event.x ?? 0, event.y ?? 0);
  return at === null ? null : index * series + at;
}

/** The pointer cursor over a mark that filters, and the click. Without a drill the plot is unchanged. */
export function drillOptions(drill: ChartDrill | undefined, pie: boolean) {
  if (drill === undefined) {
    return {};
  }
  return {
    onHover(event: ChartEvent, _elements: ActiveElement[], chart: Chart) {
      const index = indexAt(chart, event, pie, drill.series);
      chart.canvas.style.cursor = index !== null && drill.clickable(index) ? 'pointer' : '';
    },
    onClick(event: ChartEvent, _elements: ActiveElement[], chart: Chart) {
      const index = indexAt(chart, event, pie, drill.series);
      if (index !== null) {
        drill.pick(index, event.native, chart.canvas);
      }
    },
  };
}
