import type { UseQueryResult } from '@tanstack/react-query';

import type { ChartType, Layout, Question, QueryResult } from '../../api/types';
import { SortedTable } from '../../components/SortedTable';
import { plural, t } from '../../i18n';
import { CardBody } from '../dashboards/CardBody';
import { numbersShown } from '../dashboards/cardKind';
import { formatNumber } from '../dashboards/charts/format';
import { AnswerStage } from './AnswerStage';

interface AnswerFactsProps {
  run: UseQueryResult<QueryResult>;
  /** The period and the unit its labels leave out, as a card's header has them. */
  period: string | null;
  /** Whether its rows are worth counting: a figure's are not. */
  counted: boolean;
}

/** Over the answer, what it holds: its period, how many rows and whether the server cut them. */
export function AnswerFacts({ run, period, counted }: AnswerFactsProps) {
  const rows = run.data?.rows.length ?? 0;
  return (
    <div className="flex flex-wrap items-center gap-x-4 text-label text-muted empty:hidden">
      {period !== null && <span>{period}</span>}
      {counted && rows > 0 && <span>{plural('table.rows', rows, formatNumber(rows))}</span>}
      {run.data?.truncated === true && (
        <span title={t('table.truncated')} className="inline-flex h-5.5 items-center rounded-xs border border-seam-strong px-2 text-label-small">
          {t('widget.truncated')}
        </span>
      )}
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
    return <SortedTable result={run.data} columns={columns} money={question.visual_config.money} variant="card" footer={false} />;
  }
  const editTo = question.can_build && question.lock === null ? `/questions/${String(question.id)}/edit` : undefined;
  const face = { id: question.id, title: question.title, chart_type: form, visual_config: question.visual_config, ...STAGE_SIZE };
  return <CardBody widget={face} run={run} actions={{ onClearFilters, editTo }} />;
}

interface QuestionResultProps {
  question: Question;
  run: UseQueryResult<QueryResult>;
  form: ChartType;
  shape: Layout;
  /** Set when filters are applied; an empty result then offers to clear them. */
  onClearFilters: (() => void) | undefined;
}

/** The question drawn by the board's own parts on the answer stage, which fills the window under the header. */
export function QuestionResult({ question, run, form, shape, onClearFilters }: QuestionResultProps) {
  return (
    <AnswerStage
      label={question.title}
      answer={question}
      form={form}
      drawn={run.isSuccess && run.data.rows.length > 0}
      shape={shape}
      numbers={numbersShown({ ...question, chart_type: form }, run.data)}
      className="data-[shape=seamed]:-mx-6 data-[shape=seamed]:border-y data-[shape=seamed]:border-seam max-phone:data-[shape=seamed]:-mx-3.5"
    >
      <Drawing question={question} run={run} form={form} onClearFilters={onClearFilters} />
    </AnswerStage>
  );
}
