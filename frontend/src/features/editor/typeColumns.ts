import type { QueryResult, VisualConfig } from '../../api/types';

/** What each type's settings need: the card's settings, the last preview's result, and how to write a column's name. */
export interface TypeColumnsProps {
  visual: VisualConfig;
  result: QueryResult;
  label: (column: string) => string;
  onVisual: (visual: VisualConfig) => void;
}
