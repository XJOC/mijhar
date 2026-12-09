import type { ActiveElement, Chart, ChartEvent } from 'chart.js';

/** What a Chart.js plot needs to know about its marks: no knowledge of filters. */
export interface ChartDrill {
  clickable: (index: number) => boolean;
  /** `native` is the browser event of the click, which tells touch from mouse. */
  pick: (index: number, native: Event | null, canvas: HTMLCanvasElement) => void;
  /** The index kept at full strength; the rest dim. Null when the filter holds none of this card's values. */
  lit: number | null;
}

/**
 * The category under the pointer. A column's whole slot answers to a click
 * (the nearest x, wherever the pointer is vertically); a slice must be hit.
 */
function indexAt(chart: Chart, event: ChartEvent, pie: boolean): number | null {
  if (event.native === null) {
    return null;
  }
  const hit = chart.getElementsAtEventForMode(event.native, pie ? 'nearest' : 'index', { intersect: pie }, false)[0];
  return hit?.index ?? null;
}

/** The pointer cursor over a mark that filters, and the click. Without a drill the plot is unchanged. */
export function drillOptions(drill: ChartDrill | undefined, pie: boolean) {
  if (drill === undefined) {
    return {};
  }
  return {
    onHover(event: ChartEvent, _elements: ActiveElement[], chart: Chart) {
      const index = indexAt(chart, event, pie);
      chart.canvas.style.cursor = index !== null && drill.clickable(index) ? 'pointer' : '';
    },
    onClick(event: ChartEvent, _elements: ActiveElement[], chart: Chart) {
      const index = indexAt(chart, event, pie);
      if (index !== null) {
        drill.pick(index, event.native, chart.canvas);
      }
    },
  };
}
