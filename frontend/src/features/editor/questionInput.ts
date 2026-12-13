// What the question editor holds and sends. A question has the content of a card and no place on a board.

import type { ChartType, DashboardFilter, Question, QuestionBody } from '../../api/types';
import { isBlank } from '../admin/validate';
import { isKpiLike } from '../dashboards/cardKind';
import { filtersToSend } from '../dashboards/filters';
import { COLUMNS } from '../dashboards/units';
import { visualFor } from './typeConfig';
import type { CardAccess } from './useBuilderCard';
import { sentCard, type SavedContent, type WidgetForm } from './widgetInput';

/** The cells a question is drawn in, alone and the width of the page: a figure is short, a table tall. */
export function questionSize(type: ChartType): { width: number; height: number } {
  if (isKpiLike(type)) {
    return { width: COLUMNS, height: 1 };
  }
  return { width: COLUMNS, height: type === 'table' ? 3 : 2 };
}

/** A saved question's content, as the editor opens it. */
export function questionContent(question: Question): SavedContent {
  return {
    title: question.title,
    chart_type: question.chart_type,
    sql_query: question.sql_query ?? '',
    rows_sql: question.rows_sql ?? null,
    visual_config: question.visual_config,
    project_id: question.project_id,
    builder: question.builder ?? null,
    ...questionSize(question.chart_type),
  };
}

/**
 * The body of POST and PUT /admin/questions, by the rules of a card: whoever does not use the database sends nothing
 * a database would run, and a values query they were not sent is left out, so the server keeps its own.
 */
export function toQuestionBody(form: WidgetForm, folderId: number, filters: readonly DashboardFilter[], access: CardAccess): QuestionBody {
  const body: QuestionBody = {
    folder_id: folderId,
    title: form.title.trim(),
    chart_type: form.chart_type,
    project_id: form.project_id,
    sql_query: form.sql_query,
    builder: form.builder,
    rows_sql: isBlank(form.rows_sql) ? null : form.rows_sql,
    visual_config: visualFor(form.chart_type, form.visual_config),
    filters: filtersToSend(filters),
  };
  return sentCard(body, access);
}

/** The filters a preview can run with while the list is being written: those with a name, once each. */
export function namedFilters(filters: readonly DashboardFilter[]): DashboardFilter[] {
  return filters.filter((filter, index) => filter.name !== '' && filters.findIndex((other) => other.name === filter.name) === index);
}
