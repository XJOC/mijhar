import type { UseQueryResult } from '@tanstack/react-query';

import type { ChartType, Layout, Question, QueryResult } from '../../api/types';
import { DataTable } from '../../components/DataTable';
import { Icon } from '../../components/icons';
import { plural, t } from '../../i18n';
import { UpdatedAt } from '../dashboards/BoardFreshness';
import { CardBody } from '../dashboards/CardBody';
import { isKpiLike, isLoneFigure } from '../dashboards/cardKind';
import { formatNumber } from '../dashboards/charts/format';

interface AnswerFactsProps {
  run: UseQueryResult<QueryResult>;
  /** The period and the unit its labels leave out, as a card's header has them. */
  period: string | null;
  /** Whether its rows are worth counting: a figure's are not. */
  counted: boolean;
}

/**
 * Under the title, what the answer holds: its period, how many rows and whether the server cut them; then when it
 * arrived, beside the way to ask again. The line keeps its height while the answer is on its way, so what is under it
 * stays still.
 */
export function AnswerFacts({ run, period, counted }: AnswerFactsProps) {
  const rows = run.data?.rows.length ?? 0;
  return (
    <div className="flex min-h-7 flex-wrap items-center gap-x-4 text-label text-muted">
      {period !== null && <span>{period}</span>}
      {counted && rows > 0 && <span>{plural('table.rows', rows, formatNumber(rows))}</span>}
      {run.data?.truncated === true && (
        <span title={t('table.truncated')} className="inline-flex h-5.5 items-center rounded-xs border border-seam-strong px-2 text-label-small">
          {t('widget.truncated')}
        </span>
      )}
      <div className="flex items-center gap-x-1">
        {run.isSuccess && <UpdatedAt at={run.dataUpdatedAt} />}
        <button
          type="button"
          disabled={run.isFetching}
          onClick={() => void run.refetch()}
          className="inline-flex h-7 items-center gap-1.5 rounded-xs px-2 font-medium text-ink-2 hover:bg-nav-hover hover:text-ink disabled:cursor-not-allowed max-phone:h-11"
        >
          <Icon name="refresh" size={16} className={run.isFetching ? 'animate-spin' : ''} />
          {t('widget.refresh')}
        </button>
      </div>
    </div>
  );
}

// A stage is wider and taller than any board cell, so every drawing gets the room of a large card.
const STAGE_SIZE = { width: 12, height: 3 };

interface DrawingProps {
  question: Question;
  run: UseQueryResult<QueryResult>;
  /** How it is drawn: the question's own type, or the one the reader switched to. */
  form: ChartType;
  onClearFilters: (() => void) | undefined;
}

function Drawing({ question, run, form, onClearFilters }: DrawingProps) {
  const drawn = run.isSuccess && run.data.rows.length > 0;
  // The rows already on the screen, so switching runs nothing. Marks do nothing on this page.
  if (form === 'table' && drawn) {
    const columns = question.chart_type === 'table' ? question.visual_config.table_columns : undefined;
    return <DataTable result={run.data} columns={columns} money={question.visual_config.money} variant="card" footer={false} />;
  }
  const editTo = question.can_build && question.lock === null ? `/questions/${String(question.id)}/edit` : undefined;
  const face = { id: question.id, title: question.title, chart_type: form, visual_config: question.visual_config, ...STAGE_SIZE };
  return <CardBody widget={face} run={run} actions={{ onClearFilters, editTo }} />;
}

/** How the drawing sits in the stage: a table meets its edges, a lone figure or a message stands in the middle. */
function frameClass(question: Question, drawn: boolean, form: ChartType): string {
  if (!drawn) {
    return 'justify-center p-4 text-center [&_div]:justify-center';
  }
  if (form === 'table') {
    return '';
  }
  if (!isKpiLike(form)) {
    return 'p-4';
  }
  if (!isLoneFigure(question)) {
    // The trend runs to the stage's edges and foot, as on a board.
    return 'px-(--cell-x) pt-5 pb-(--cell-b)';
  }
  // A huge figure keeps clear of the edges; a seamed stage's edges are the window's.
  const air = 'px-12 py-4 max-phone:px-4 [--figure-align:center]';
  return form === 'gauge' ? air : `${air} [&>*]:my-auto [&>*]:shrink-0`;
}

// The ring is as wide as the box is tall, so the group is held near that and its names sit beside it, not at the
// stage's far edge.
const PIE_GROUP = 'p-4 [container-type:size] [&>*]:mx-auto [&>*]:w-full [&>*]:max-w-[calc(100cqb+30rem)]';

// Phones scroll as one page, so the stage takes a height of its own there. A lone figure is one line: it stands on a
// band of colour, and what follows the answer stays in sight.
const HEIGHT = {
  figure: 'phone:h-[clamp(20rem,46dvh,26rem)] phone:flex-none max-phone:min-h-64',
  trend: 'max-phone:min-h-[52dvh]',
  drawing: 'max-phone:h-[70dvh] max-phone:flex-none',
} as const;

interface QuestionResultProps {
  question: Question;
  run: UseQueryResult<QueryResult>;
  form: ChartType;
  /** The organization's card shape: seamed meets the edges of the page, spaced is a card inside them. */
  shape: Layout;
  /** Set when filters are applied; an empty result then offers to clear them. */
  onClearFilters: (() => void) | undefined;
}

/** The question drawn by the board's own parts on the answer stage, which fills the window under the header. */
export function QuestionResult({ question, run, form, shape, onClearFilters }: QuestionResultProps) {
  const drawn = run.isSuccess && run.data.rows.length > 0;
  // The brand's colour marks one number, with its trend or without, and nothing else.
  const figure = drawn && form === 'kpi';
  const height = !isKpiLike(form) ? HEIGHT.drawing : isLoneFigure(question) ? HEIGHT.figure : HEIGHT.trend;
  const pie = drawn && form === 'pie';
  return (
    <section
      aria-label={question.title}
      data-shape={shape}
      data-figure={figure || undefined}
      className={`answer-stage relative flex min-h-80 flex-1 flex-col overflow-hidden not-data-figure:bg-panel data-[shape=seamed]:-mx-6 data-[shape=seamed]:border-y data-[shape=seamed]:border-seam max-phone:data-[shape=seamed]:-mx-3.5 ${height}`}
    >
      {/* Out of the flow, so long rows scroll inside the stage instead of stretching it. */}
      <div className="absolute inset-0 flex flex-col">
        <div className={`@container flex min-h-0 flex-1 flex-col overflow-auto ${pie ? PIE_GROUP : frameClass(question, drawn, form)}`}>
          <Drawing question={question} run={run} form={form} onClearFilters={onClearFilters} />
        </div>
      </div>
    </section>
  );
}
