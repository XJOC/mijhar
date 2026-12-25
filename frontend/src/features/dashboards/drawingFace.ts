import type { ChartType, QueryResult, VisualConfig } from '../../api/types';
import { t } from '../../i18n';
import { CHART_TYPE_LABEL } from '../editor/chartTypes';
import { numbersShown } from './cardKind';
import { drawsBarList } from './charts/barLayout';

/**
 * A drawing's word and picture as the reader sees it. Bars of a few names lie one under another, and are called and
 * pictured so; over time the same type stands as columns.
 */
export function drawingFace(type: ChartType, visual: VisualConfig, result: QueryResult | undefined): { word: string; icon: ChartType } {
  if (type === 'kpi') {
    return { word: t(numbersShown({ chart_type: type, visual_config: visual }, result) > 0 ? 'question.view_numbers' : 'question.view_number'), icon: type };
  }
  if (type === 'pivot' && visual.pivot_levels === undefined) {
    return { word: t('question.view_matrix'), icon: type };
  }
  return drawsBarList(type, visual, result) ? { word: t('question.view_bars'), icon: 'hbar' } : { word: t(CHART_TYPE_LABEL[type]), icon: type };
}
