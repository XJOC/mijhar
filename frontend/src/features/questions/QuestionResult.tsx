import type { UseQueryResult } from '@tanstack/react-query';

import type { Layout, Question, QueryResult } from '../../api/types';
import { DataTable } from '../../components/DataTable';
import { plural, t } from '../../i18n';
import { CardBody } from '../dashboards/CardBody';
import { isKpiLike } from '../dashboards/cardKind';
import { formatNumber } from '../dashboards/charts/format';
import { Freshness } from '../dashboards/WidgetHeader';

/**
 * The foot of the stage: how many rows, whether the server cut them, and when they arrived. A figure's row count
 * says nothing, and an empty result already says it has none.
 */
function Foot({ run, counted }: { run: UseQueryResult<QueryResult>; counted: boolean }) {
  if (!run.isSuccess) {
    return null;
  }
  const rows = run.data.rows.length;
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-seam px-4 py-2 text-label text-muted max-phone:[&>span]:inline-flex">
      <span className="flex flex-wrap items-center gap-2">
        {counted && rows > 0 && plural('table.rows', rows, formatNumber(rows))}
        {run.data.truncated && (
          <span title={t('table.truncated')} className="inline-flex h-5.5 items-center rounded-xs border border-seam-strong px-2 text-label-small">
            {t('widget.truncated')}
          </span>
        )}
      </span>
      <Freshness run={run} />
    </div>
  );
}

export type View = 'chart' | 'table';

// A stage is wider and taller than any board cell, so every drawing gets the room of a large card.
const STAGE_SIZE = { width: 12, height: 3 };

/** A figure that stands alone in the middle of the stage; a series has its line under it, which fills the rest. */
function isCentred(question: Question): boolean {
  const { chart_type: type, visual_config: visual } = question;
  return type === 'progress' || (type === 'kpi' && visual.kpi_mode !== 'series');
}

interface DrawingProps {
  question: Question;
  run: UseQueryResult<QueryResult>;
  /** The result's rows as a table: the question's own type, or the other side of the switch. */
  asTable: boolean;
  onClearFilters: (() => void) | undefined;
}

function Drawing({ question, run, asTable, onClearFilters }: DrawingProps) {
  const drawn = run.isSuccess && run.data.rows.length > 0;
  // The rows already on the screen, so switching runs nothing. Marks do nothing on this page.
  if (asTable && drawn) {
    const columns = question.chart_type === 'table' ? question.visual_config.table_columns : undefined;
    return <DataTable result={run.data} columns={columns} money={question.visual_config.money} variant="card" footer={false} />;
  }
  const editTo = question.can_build && question.lock === null ? `/questions/${String(question.id)}/edit` : undefined;
  const face = { id: question.id, title: question.title, chart_type: question.chart_type, visual_config: question.visual_config, ...STAGE_SIZE };
  return <CardBody widget={face} run={run} actions={{ onClearFilters, editTo }} />;
}

/** How the drawing sits in the stage: a table meets its edges, a lone figure or a message stands in the middle. */
function frameClass(question: Question, drawn: boolean, table: boolean): string {
  if (!drawn) {
    return 'justify-center p-4 text-center [&_div]:justify-center';
  }
  if (table) {
    return '';
  }
  if (!isKpiLike(question.chart_type)) {
    return 'p-4';
  }
  if (question.visual_config.kpi_mode === 'series') {
    // The trend runs to the stage's edges and foot, as on a board.
    return 'px-(--cell-x) pt-5 pb-(--cell-b)';
  }
  // A huge figure keeps clear of the edges; a seamed stage's edges are the window's.
  const air = 'px-12 py-4 max-phone:px-4 [--figure-align:center]';
  return isCentred(question) ? `${air} [&>*]:my-auto [&>*]:shrink-0` : air;
}

// The ring is as wide as the box is tall, so the group is held near that and its names sit beside it, not at the
// stage's far edge.
const PIE_GROUP = 'p-4 [container-type:size] [&>*]:mx-auto [&>*]:w-full [&>*]:max-w-[calc(100cqb+30rem)]';

interface QuestionResultProps {
  question: Question;
  run: UseQueryResult<QueryResult>;
  view: View;
  /** The organization's card shape: seamed meets the edges of the page, spaced is a card inside them. */
  shape: Layout;
  /** Set when filters are applied; an empty result then offers to clear them. */
  onClearFilters: (() => void) | undefined;
}

/** The question drawn by the board's own parts on the answer stage, which fills the window under the header. */
export function QuestionResult({ question, run, view, shape, onClearFilters }: QuestionResultProps) {
  const drawn = run.isSuccess && run.data.rows.length > 0;
  const table = view === 'table' || question.chart_type === 'table';
  // The brand's colour marks one number, with its trend or without, and nothing else.
  const figure = drawn && !table && question.chart_type === 'kpi';
  // Phones scroll as one page, so the stage takes a height of its own there.
  const phone = isKpiLike(question.chart_type) && !table ? 'max-phone:min-h-[52dvh]' : 'max-phone:h-[70dvh] max-phone:flex-none';
  const pie = drawn && !table && question.chart_type === 'pie';
  return (
    <section
      aria-label={question.title}
      data-shape={shape}
      data-figure={figure || undefined}
      className={`answer-stage relative flex min-h-90 flex-1 flex-col overflow-hidden not-data-figure:bg-panel data-[shape=seamed]:-mx-6 data-[shape=seamed]:border-y data-[shape=seamed]:border-seam max-phone:data-[shape=seamed]:-mx-3.5 ${phone}`}
    >
      {/* Out of the flow, so long rows scroll inside the stage instead of stretching it. */}
      <div className="absolute inset-0 flex flex-col">
        <div className={`@container flex min-h-0 flex-1 flex-col overflow-auto ${pie ? PIE_GROUP : frameClass(question, drawn, table)}`}>
          <Drawing question={question} run={run} asTable={table} onClearFilters={onClearFilters} />
        </div>
        <Foot run={run} counted={table || !isKpiLike(question.chart_type)} />
      </div>
    </section>
  );
}
