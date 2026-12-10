import type { UseQueryResult } from '@tanstack/react-query';

import type { ChartType, Question, QueryResult } from '../../api/types';
import { plural, t } from '../../i18n';
import { CardBody } from '../dashboards/CardBody';
import { isKpiLike } from '../dashboards/cardKind';
import { drawsBarList } from '../dashboards/charts/barLayout';
import { formatNumber } from '../dashboards/charts/format';
import { Freshness } from '../dashboards/WidgetHeader';
import { questionSize } from '../editor/questionInput';

/**
 * How tall the drawing is. A plot needs a height of its own, a little over two board rows; a figure takes one row;
 * a list and a table take what their rows need, up to three, and scroll inside.
 */
function heightClass(question: Question, result: QueryResult | undefined): string {
  const { chart_type: type, visual_config: visual } = question;
  if (isKpiLike(type)) {
    return 'min-h-(--board-row)';
  }
  if (type === 'table' || type === 'hbar' || type === 'funnel' || drawsBarList(type, visual, result)) {
    return 'min-h-(--board-row) max-h-[calc(var(--board-row)*3)]';
  }
  return 'h-[calc(var(--board-row)*2.4)] max-phone:h-[calc(var(--board-row)*2)]';
}

/**
 * Under the drawing: how many rows, whether the server cut them, and when they arrived. A figure's row count says
 * nothing, a table writes its own, and an empty result already says it has none.
 */
function Foot({ run, type }: { run: UseQueryResult<QueryResult>; type: ChartType }) {
  if (!run.isSuccess) {
    return null;
  }
  const rows = run.data.rows.length;
  const counted = rows > 0 && type !== 'table' && !isKpiLike(type);
  return (
    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-seam pt-2 text-label text-muted">
      <span className="flex flex-wrap items-center gap-2">
        {counted && plural('table.rows', rows, formatNumber(rows))}
        {run.data.truncated && (
          <span title={t('table.truncated')} className="inline-flex h-5.5 items-center rounded-sm border border-seam-strong px-2 text-label-small">
            {t('widget.truncated')}
          </span>
        )}
      </span>
      <Freshness run={run} />
    </div>
  );
}

interface QuestionResultProps {
  question: Question;
  run: UseQueryResult<QueryResult>;
  /** Set when filters are applied; an empty result then offers to clear them. */
  onClearFilters: (() => void) | undefined;
}

/** The question drawn by the board's own parts, one panel the width of the page. Its marks do nothing here. */
export function QuestionResult({ question, run, onClearFilters }: QuestionResultProps) {
  const editTo = question.can_build && question.lock === null ? `/questions/${String(question.id)}/edit` : undefined;
  const face = { id: question.id, title: question.title, chart_type: question.chart_type, visual_config: question.visual_config, ...questionSize(question.chart_type) };
  return (
    <section aria-label={question.title} className="@container rounded-md border border-seam bg-panel px-3.5 pt-3 pb-2.5">
      <div className={`flex flex-col overflow-auto ${heightClass(question, run.data)}`}>
        <CardBody widget={face} run={run} actions={{ onClearFilters, editTo }} stamped={false} />
      </div>
      <Foot run={run} type={question.chart_type} />
    </section>
  );
}
