import type { Cell } from '../../../api/types';
import { MAX_COLUMNS, MAX_ROWS } from './pivot';
import { decimalText, pivotValue } from './pivotTotals';

const MAX_LEVELS = 3;

export type PivotMember = { id: string | null; label: string | null };

export type PivotLevelRow = {
  level: number;
  path: readonly PivotMember[];
  channel: PivotMember | 'all';
  value: Cell;
};

/** One metric from one authorized snapshot. The empty path holds the footer. */
export type PivotLevelResult = {
  metric: string;
  truncated: boolean;
  rows: readonly PivotLevelRow[];
};

export type PivotNode = {
  key: string;
  path: PivotMember[];
  cells: (string | null)[];
  total?: string | null;
  children: PivotNode[];
};

export type PivotTree = {
  metric: string;
  channels: PivotMember[];
  hasTotals: boolean;
  root: PivotNode;
};

type Problem = 'truncated' | 'empty' | 'dimension' | 'levels' | 'rows' | 'cols' | 'duplicate' | 'value';
type TreeResult = { ok: true; tree: PivotTree } | { ok: false; problem: Problem };

type Scope = {
  path: PivotMember[];
  children: Map<PivotMember['id'], Scope>;
  cells: Map<PivotMember['id'], string | null>;
  total?: string | null;
};

function scope(path: PivotMember[]): Scope {
  return { path, children: new Map(), cells: new Map() };
}

function validMember(member: PivotMember): boolean {
  return (member?.id === null || typeof member?.id === 'string')
    && (member.label === null || typeof member.label === 'string');
}

function toNode(source: Scope, channels: PivotMember[], hasTotals: boolean): PivotNode {
  return {
    // Expansion follows the full path even if a label, the metric or the row order changes.
    key: JSON.stringify(source.path.map(member => member.id)),
    path: source.path,
    cells: channels.map(channel => source.cells.get(channel.id) ?? null),
    ...(hasTotals ? { total: source.total } : {}),
    children: Array.from(source.children.values(), child => toNode(child, channels, hasTotals)),
  };
}

/** Each of the 500 paths and the footer gets at most 24 channels and one independent total. */
export function computePivotLevels(result: PivotLevelResult): TreeResult {
  if (result.truncated) return { ok: false, problem: 'truncated' };
  if (result.rows.length === 0) return { ok: false, problem: 'empty' };
  if (!result.metric) return { ok: false, problem: 'dimension' };

  const root = scope([]);
  const columns = new Map<PivotMember['id'], PivotMember>();
  let nodes = 0;
  let totals = 0;
  for (const { level, path, channel, value } of result.rows) {
    if (level !== path.length || level > MAX_LEVELS) return { ok: false, problem: 'levels' };
    let current = root;
    for (const member of path) {
      if (!validMember(member)) return { ok: false, problem: 'dimension' };
      let child = current.children.get(member.id);
      if (!child) {
        if (nodes === MAX_ROWS) return { ok: false, problem: 'rows' };
        child = scope([...current.path, member]);
        current.children.set(member.id, child);
        nodes++;
      } else if (child.path.at(-1)?.label !== member.label) {
        return { ok: false, problem: 'dimension' };
      }
      current = child;
    }

    const amount = value === null ? null : pivotValue(value);
    if (amount === undefined) return { ok: false, problem: 'value' };
    if (channel === 'all') {
      // An explicit NULL owns its key and counts towards column completeness.
      if (current.total !== undefined) return { ok: false, problem: 'duplicate' };
      current.total = decimalText(amount);
      totals++;
    } else {
      if (!validMember(channel)) return { ok: false, problem: 'dimension' };
      if (current.cells.has(channel.id)) return { ok: false, problem: 'duplicate' };
      const known = columns.get(channel.id);
      if (!known) {
        if (columns.size === MAX_COLUMNS) return { ok: false, problem: 'cols' };
        columns.set(channel.id, channel);
      } else if (known.label !== channel.label) {
        return { ok: false, problem: 'dimension' };
      }
      current.cells.set(channel.id, decimalText(amount));
    }
  }
  const channels = [...columns.values()];
  const hasTotals = totals === nodes + 1;
  return { ok: true, tree: { metric: result.metric, channels, hasTotals, root: toNode(root, channels, hasTotals) } };
}
