// Where a saved question's card goes on a board.

import type { DashboardView, NewCardPlace, QuestionSummary } from '../../api/types';
import { isKpiLike } from '../dashboards/cardKind';
import { tabWidgets } from '../dashboards/tabs';
import { HALF, QUARTER } from '../dashboards/units';
import { defaultHeight } from '../editor/widgetInput';
import { nextPosition } from '../editor/widgetList';

/** The body that puts the question after the last card of the tab, or of a dashboard without tabs. */
export function placing(view: DashboardView, question: Pick<QuestionSummary, 'id' | 'chart_type'>, tabId: number | null): NewCardPlace {
  const cards = tabWidgets(view.widgets, tabId === null ? null : { id: tabId });
  return {
    dashboard_id: view.id,
    question_id: question.id,
    tab_id: tabId,
    position: nextPosition(cards),
    width: isKpiLike(question.chart_type) ? QUARTER : HALF,
    height: defaultHeight(question.chart_type),
  };
}
