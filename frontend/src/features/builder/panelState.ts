import type { BuilderCondition, BuilderJoin, BuilderSort } from '../../api/builder';
import type { ColumnAction } from './columnActions';

/**
 * Which picker or editor is open. An editor keeps its own copy of the choice until "تم", so closing it any
 * other way changes nothing. `join` is the related table a new condition's column came from: it joins the question
 * with the condition.
 */
export type PanelState =
  | { kind: 'table' }
  | { kind: 'join-add' }
  | { kind: 'join-edit'; index: number }
  | { kind: 'computed'; index: number | null }
  | { kind: 'columns' }
  | { kind: 'measure-fn' }
  | { kind: 'pick'; action: ColumnAction }
  | { kind: 'cond'; index: number | null; draft: BuilderCondition; join: BuilderJoin | null }
  | { kind: 'measure'; index: number }
  | { kind: 'break'; index: number }
  | { kind: 'sort'; index: number | null; draft: BuilderSort }
  | { kind: 'limit' };

/** The pill a panel belongs to, so that pill shows the open ring. */
export function pillKeyOf(state: PanelState | null): string | null {
  if (state === null) {
    return null;
  }
  switch (state.kind) {
    case 'table':
      return 'table';
    case 'join-edit':
      return `join:${String(state.index)}`;
    case 'computed':
      return state.index === null ? null : `computed:${String(state.index)}`;
    case 'columns':
      return 'columns';
    case 'cond':
      return state.index === null ? null : `condition:${String(state.index)}`;
    case 'measure':
      return `measure:${String(state.index)}`;
    case 'break':
      return `breakdown:${String(state.index)}`;
    case 'sort':
      return state.index === null ? null : `sort:${String(state.index)}`;
    case 'limit':
      return 'limit';
    default:
      return null;
  }
}

export type OpenPanel = (state: PanelState, anchor: HTMLElement) => void;
