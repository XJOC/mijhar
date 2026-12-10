// Where a saved question's card goes on a board, and the address of its page.

import type { DashboardView, FilterValues, NewCardPlace, QuestionSummary } from '../../api/types';
import { isKpiLike } from '../dashboards/cardKind';
import { tabWidgets } from '../dashboards/tabs';
import { defaultHeight } from '../editor/widgetInput';
import { nextPosition } from '../editor/widgetList';

/** A figure takes one column and anything drawn takes two, the sizes a new card of the type starts at. */
const FIGURE_WIDTH = 1;
const CHART_WIDTH = 2;

/** The body that puts the question after the last card of the tab, or of a dashboard without tabs. */
export function placing(view: DashboardView, question: Pick<QuestionSummary, 'id' | 'chart_type'>, tabId: number | null): NewCardPlace {
  const cards = tabWidgets(view.widgets, tabId === null ? null : { id: tabId });
  return {
    dashboard_id: view.id,
    question_id: question.id,
    tab_id: tabId,
    position: nextPosition(cards),
    width: isKpiLike(question.chart_type) ? FIGURE_WIDTH : CHART_WIDTH,
    height: defaultHeight(question.chart_type),
  };
}

/** The question's page, with the filter values a board holds: its filters of the same name read them. */
export function questionPath(id: number, values: FilterValues = {}): string {
  const params = new URLSearchParams();
  for (const [name, list] of Object.entries(values)) {
    for (const value of list) {
      params.append(name, value);
    }
  }
  const query = params.toString();
  return `/questions/${String(id)}${query === '' ? '' : `?${query}`}`;
}
