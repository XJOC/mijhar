/** One value under the pointer: which series, which row, and the value drawn. */
export interface TipPoint {
  series: number;
  index: number;
  value: number | null;
}

/**
 * What the card draws as the tooltip. A canvas tooltip cannot hold the riyal
 * symbol as a drawing, so Chart.js only reports where the pointer is.
 */
export interface ChartTip {
  points: TipPoint[];
  /** The pointer's x in pixels from the canvas's left edge. */
  x: number;
  /** The top of the plot for axis charts, the slice's centre for a pie. */
  y: number;
  /** Past 55% of the width the tooltip moves to the crosshair's left (DESIGN.md, Line chart). */
  flip: boolean;
  centred: boolean;
}

// The share of the width past which the tooltip flips sides (DESIGN.md).
const FLIP_AT = 0.55;

/** The part of Chart.js's tooltip model the card reads. */
interface Model {
  opacity: number;
  caretX: number;
  caretY: number;
  dataPoints: { datasetIndex: number; dataIndex: number; raw: unknown }[];
}

interface TipChart {
  width: number;
  chartArea: { top: number };
}

/** The tooltip for Chart.js's current state, or null when the pointer has left the plot. */
export function readTip(model: Model, width: number, plotTop: number, pie: boolean): ChartTip | null {
  if (model.opacity === 0 || model.dataPoints.length === 0) {
    return null;
  }
  return {
    points: model.dataPoints.map((point) => ({
      series: point.datasetIndex,
      index: point.dataIndex,
      value: typeof point.raw === 'number' ? point.raw : null,
    })),
    x: model.caretX,
    y: pie ? model.caretY : plotTop,
    flip: model.caretX > width * FLIP_AT,
    centred: pie,
  };
}

/** Same place and same points: React keeps the old tooltip instead of drawing it again. */
export function sameTip(a: ChartTip | null, b: ChartTip | null): boolean {
  if (a === null || b === null) {
    return a === b;
  }
  return (
    a.x === b.x &&
    a.y === b.y &&
    a.points.length === b.points.length &&
    a.points.every((point, i) => point.series === b.points[i]?.series && point.index === b.points[i]?.index)
  );
}

export type OnTip = (tip: ChartTip | null) => void;

/** Chart.js's own tooltip off; its state goes to `onTip`, which the card draws. */
export function htmlTooltip(onTip: OnTip, pie: boolean) {
  return {
    enabled: false,
    // A method, not an arrow: Chart.js types it per chart type, and a method accepts the narrower model.
    external({ chart, tooltip }: { chart: TipChart; tooltip: Model }) {
      onTip(readTip(tooltip, chart.width, chart.chartArea.top, pie));
    },
  };
}
