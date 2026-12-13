import { FLOW_LIMIT, type Flow, type FlowNode, type Sankey } from './sankey';
import type { Size } from './useSize';

export const BAR = 10;
const GAP = 14;

export interface NodeBox {
  node: FlowNode;
  x: number;
  y: number;
  height: number;
  center: number;
  label: boolean;
}

export interface Ribbon {
  flow: Flow;
  start: number;
  end: number;
  thickness: number;
  path: string;
}

export interface SankeyLayout {
  boxes: NodeBox[];
  ribbons: Ribbon[];
  gutter: number;
  step: number;
}

export function nodeLimit(width: number): number {
  return width < 400 ? 20 : 40;
}

export function tooMany(chart: Sankey, width: number): boolean {
  return chart.count > nodeLimit(width) || chart.flows.length > FLOW_LIMIT;
}

function place(layer: NodeBox[], height: number, gap: number) {
  const used = layer.reduce((total, box) => total + box.height, 0) + gap * (layer.length - 1);
  let y = (height - used) / 2;
  let bottom = -Infinity;
  for (const box of layer) {
    box.y = y;
    box.center = y + box.height / 2;
    const half = box.height >= 26 ? 15 : 8;
    box.label = box.center - half >= bottom;
    if (box.label) bottom = box.center + half;
    y += box.height + gap;
  }
}

// Reorder each layer by its neighbours' weighted centres, then let the next layer use the new positions.
function sweep(layers: NodeBox[][], height: number, gap: number) {
  const boxes = new Map(layers.flat().map((box) => [box.node, box]));
  for (let pass = 0; pass < 4; pass++) {
    const forward = pass % 2 === 0;
    const order = forward ? layers : [...layers].reverse();
    for (const layer of order.slice(1)) {
      const ranks = new Map<FlowNode, number>();
      for (const { node } of layer) {
        const links = forward ? node.incoming : node.outgoing;
        let rank = 0;
        let sum = 0;
        for (const flow of links) {
          const neighbor = boxes.get(forward ? flow.source : flow.target);
          const weight = flow.weight / node.weight;
          rank += (neighbor?.center ?? 0) * weight;
          sum += weight;
        }
        ranks.set(node, sum ? rank / sum : 0);
      }
      layer.sort((a, b) => (ranks.get(a.node) ?? 0) - (ranks.get(b.node) ?? 0));
      place(layer, height, gap);
    }
  }
}

function path(x: number, z: number, y: number, v: number, h: number): string {
  const mid = (x + z) / 2;
  return ['M', x, y, 'C', mid, y, mid, v, z, v, 'L', z, v + h, 'C', mid, v + h, mid, y + h, x, y + h, 'Z'].join(' ');
}

/** Stack ribbons at each end in neighbour order. Unequal in/out amounts leave a visible gap. */
function ribbons(boxes: NodeBox[], pixels: (weight: number) => number): Ribbon[] {
  const positions = new Map(boxes.map((box) => [box.node, box]));
  const ends = new Map<Flow, number>();
  for (const box of boxes) {
    let offset = box.y;
    const top = (flow: Flow) => positions.get(flow.source)?.y ?? 0;
    for (const flow of [...box.node.incoming].sort((a, b) => top(a) - top(b))) {
      ends.set(flow, offset);
      offset += pixels(flow.weight);
    }
  }
  const result: Ribbon[] = [];
  for (const box of boxes) {
    let start = box.y;
    const top = (flow: Flow) => positions.get(flow.target)?.y ?? 0;
    for (const flow of [...box.node.outgoing].sort((a, b) => top(a) - top(b))) {
      const end = ends.get(flow) ?? 0;
      const thickness = pixels(flow.weight);
      const x = positions.get(flow.target)?.x ?? 0;
      result.push({ flow, start, end, thickness, path: path(box.x + BAR, x, start, end, thickness) });
      start += thickness;
    }
  }
  return result;
}

/** Logical coordinates. The SVG mirrors for RTL, while the text stays in the document direction. */
export function layoutSankey(chart: Sankey, { width, height }: Size, rows: number, phone: boolean): SankeyLayout | null {
  const { layers } = chart;
  if (width < 300 || rows < 2 || height < 44 || tooMany(chart, width) || (phone && layers.length > 3)) return null;
  const gutter = Math.min(132, Math.round(width * 0.19));
  const step = (width - 2 * gutter - BAR) / (layers.length - 1);
  if (step < 40) return null;
  const most = Math.max(...layers.map((layer) => layer.length));
  const gap = Math.min(GAP, height / (2 * most));
  // Normalise first to keep tiny flows and very large totals in finite pixel coordinates.
  const peak = Math.max(...layers.flat().map((node) => node.weight));
  const scale = Math.min(...layers.map((layer) => {
    const total = layer.reduce((sum, node) => sum + node.weight / peak, 0);
    return (height - gap * (layer.length - 1)) / total;
  }));
  const pixels = (weight: number) => weight / peak * scale;
  const placed = layers.map((layer) => layer.map((node) => ({
    node, x: gutter + step * node.layer, y: 0, center: 0, height: pixels(node.weight), label: true,
  })));
  placed.forEach((layer) => place(layer, height, gap));
  sweep(placed, height, gap);
  const boxes = placed.flat();
  return { boxes, ribbons: ribbons(boxes, pixels), gutter, step };
}
