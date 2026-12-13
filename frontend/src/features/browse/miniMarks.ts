import type { OutlineCard } from '../../api/navigation';

/** The one quiet mark a cell of the miniature carries, by the kind of card (DESIGN.md, Navigation). */
export type MarkKind = 'figure' | 'line' | 'bars' | 'ring' | 'rules';

export function markOf(type: OutlineCard[2]): MarkKind {
  switch (type) {
    case 'kpi':
    case 'gauge':
    case 'progress':
      return 'figure';
    case 'line':
    case 'area':
    case 'combo':
      return 'line';
    case 'bar':
    case 'hbar':
    case 'waterfall':
    case 'sankey':
    case 'funnel':
      return 'bars';
    case 'pie':
      return 'ring';
    case 'pivot':
    case 'map':
    case 'table':
    case 'text':
    case 'heading':
      return 'rules';
  }
}
