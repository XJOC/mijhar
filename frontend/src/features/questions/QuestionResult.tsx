import type { UseQueryResult } from '@tanstack/react-query';

import type { Question, QueryResult } from '../../api/types';
import { plural, t } from '../../i18n';
import { CardBody } from '../dashboards/CardBody';
import { isKpiLike } from '../dashboards/cardKind';
import { formatNumber } from '../dashboards/charts/format';
import { Freshness } from '../dashboards/WidgetHeader';
import { questionSize } from '../editor/questionInput';

/**
 * How tall the drawing is: a figure takes what it needs, a table three board rows and scrolls inside, and a chart a
 * little over two.
 */
function heightClass(question: Question): string {
  if (isKpiLike(question.chart_type)) {
    return 'min-h-(--board-row)';
  }
  return question.chart_type === 'table'
    ? 'h-[calc(var(--board-row)*3)]'
    : 'h-[calc(var(--board-row)*2.4)] max-phone:h-[calc(var(--board-row)*2)]';
}

/** Under the drawing: how many rows, whether the server cut them, and when they arrived. */
function Foot({ run }: { run: UseQueryResult<QueryResult> }) {
  if (!run.isSuccess) {
    return null;
  }
  const rows = run.data.rows.length;
  return (
    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-seam pt-2 text-label text-muted">
      <span className="flex flex-wrap items-center gap-2">
        {plural('table.rows', rows, formatNumber(rows))}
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
      <div className={`flex min-h-0 flex-col overflow-auto ${heightClass(question)}`}>
        <CardBody widget={face} run={run} actions={{ onClearFilters, editTo }} />
      </div>
      <Foot run={run} />
    </section>
  );
}
