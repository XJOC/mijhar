import type { Cell, QueryResult, VisualConfig } from '../../../api/types';
import { currencyName } from '../../../components/currency';
import { t } from '../../../i18n';
import { fill } from '../drill';
import { formatFigure } from './figure';
import { formatNumber, toNumber } from './format';
import { addValue, decimalText, pivotValue, type Decimal } from './pivotTotals';

export const FLOW_LIMIT = 120;

export interface FlowNode {
  name: string;
  incoming: Flow[];
  outgoing: Flow[];
  input: Decimal | null;
  output: Decimal | null;
  weight: number;
  layer: number;
}

export interface Flow {
  source: FlowNode;
  target: FlowNode;
  cell: Cell;
  weight: number;
  amount: Decimal;
}

export interface Sankey {
  layers: FlowNode[][];
  flows: Flow[];
  count: number;
  total: string;
  money: boolean;
}

type SankeyResult =
  | { ok: true; chart: Sankey }
  | { ok: false; problem: 'columns' | 'names' | 'amount' | 'empty' | 'truncated' }
  | { ok: false; problem: 'cycle'; name: string };

function nodeFor(nodes: Map<string, FlowNode>, name: string): FlowNode {
  const known = nodes.get(name);
  if (known) return known;
  const node = { name, incoming: [], outgoing: [], input: null, output: null, weight: 0, layer: 0 };
  nodes.set(name, node);
  return node;
}

/** A blocked node may be downstream of a cycle. Following its remaining predecessors reaches the loop itself. */
function cycleName(remaining: Map<FlowNode, number>): string {
  const visited = new Set<FlowNode>();
  let node = remaining.keys().next().value;
  while (node && !visited.has(node)) {
    visited.add(node);
    node = node.incoming.find((flow) => remaining.has(flow.source))?.source;
  }
  return node?.name ?? '';
}

// The request's row and byte limits bound the graph to one flow and at most two nodes per input row.
function arrange(nodes: Map<string, FlowNode>, flows: Flow[], money: boolean): SankeyResult {
  const queue: FlowNode[] = [];
  const remaining = new Map<FlowNode, number>();
  let total: Decimal | null = null;
  for (const node of nodes.values()) {
    node.weight = Math.max(Number(decimalText(node.input)), Number(decimalText(node.output)));
    if (!Number.isFinite(node.weight)) return { ok: false, problem: 'amount' };
    if (node.incoming.length) {
      remaining.set(node, node.incoming.length);
    } else if (node.output) {
      queue.push(node);
      total = addValue(total, node.output);
    }
  }
  let last = 0;
  for (const node of queue) {
    last = Math.max(last, node.layer);
    for (const { target } of node.outgoing) {
      target.layer = Math.max(target.layer, node.layer + 1);
      const pending = (remaining.get(target) ?? 0) - 1;
      if (pending > 0) {
        remaining.set(target, pending);
      } else {
        remaining.delete(target);
        queue.push(target);
      }
    }
  }
  if (remaining.size > 0) return { ok: false, problem: 'cycle', name: cycleName(remaining) };
  const text = decimalText(total);
  if (text === null || !Number.isFinite(Number(text))) return { ok: false, problem: 'amount' };
  const layers = Array.from({ length: last + 1 }, (): FlowNode[] => []);
  for (const node of queue) {
    if (!node.outgoing.length) node.layer = last;
    layers[node.layer]?.push(node);
  }
  return { ok: true, chart: { layers, flows, count: nodes.size, total: text, money } };
}

/** Each row remains its own ribbon, even when two rows share the same endpoints. */
export function computeSankey(result: QueryResult, visual: VisualConfig): SankeyResult {
  if (result.truncated) return { ok: false, problem: 'truncated' };
  if (!result.rows.length) return { ok: false, problem: 'empty' };
  const { columns } = result;
  const [measure] = visual.y;
  const { x, target } = visual;
  if (!x || !target || !measure || visual.y.length !== 1) return { ok: false, problem: 'columns' };
  const fields = [x, target, measure];
  if (new Set(fields).size !== 3 || fields.some((c) => !columns.includes(c) || columns.indexOf(c) !== columns.lastIndexOf(c))) {
    return { ok: false, problem: 'columns' };
  }
  const sourceIndex = columns.indexOf(x);
  const targetIndex = columns.indexOf(target);
  const measureIndex = columns.indexOf(measure);
  const nodes = new Map<string, FlowNode>();
  const flows: Flow[] = [];
  for (const row of result.rows) {
    const from = row[sourceIndex];
    const to = row[targetIndex];
    if (typeof from !== 'string' || typeof to !== 'string' || !from.trim() || !to.trim()) return { ok: false, problem: 'names' };
    const cell = row[measureIndex] ?? null;
    const value = pivotValue(cell);
    const weight = toNumber(cell);
    if (!value || weight === null || weight <= 0) return { ok: false, problem: 'amount' };
    const source = nodeFor(nodes, from);
    const destination = nodeFor(nodes, to);
    const flow = { source, target: destination, cell, weight, amount: value };
    source.output = addValue(source.output, value);
    destination.input = addValue(destination.input, value);
    source.outgoing.push(flow);
    destination.incoming.push(flow);
    flows.push(flow);
  }
  return arrange(nodes, flows, visual.money.includes(measure));
}

// Comparing decimal text as doubles loses differences past the safe integer boundary.
function compare(a: Decimal, b: Decimal): number {
  const diff = addValue(a, { units: -b.units, scale: b.scale }).units;
  return diff < 0n ? -1 : diff > 0n ? 1 : 0;
}

export function largestFirst(a: Flow, b: Flow): number {
  return b.weight - a.weight || compare(b.amount, a.amount);
}

export function balance(node: FlowNode): number {
  if (!node.output) return 1;
  if (!node.input) return -1;
  return compare(node.input, node.output);
}

export function nodeValue(node: FlowNode): string | null {
  return decimalText(balance(node) > 0 ? node.input : node.output);
}

export function sankeyText(chart: Sankey, title: string): string {
  const top = chart.flows.reduce((best, flow) => largestFirst(flow, best) < 0 ? flow : best);
  const amount = (cell: Cell) => [formatFigure(cell), ...(chart.money ? [currencyName()] : [])].join(' ');
  return fill(t('sankey.summary'), {
    title, nodes: formatNumber(chart.count), layers: formatNumber(chart.layers.length),
    sources: formatNumber(chart.layers[0]?.length ?? 0), total: amount(chart.total),
    from: top.source.name, to: top.target.name, value: amount(top.cell),
  });
}
