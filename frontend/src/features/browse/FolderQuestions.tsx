// A folder page's saved questions: a line each, so they read apart from the dashboard tiles above them.

import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { Link } from 'react-router';

import { questionListQuery } from '../../api/questions';
import type { QuestionSummary, WorkspaceFolder } from '../../api/types';
import { ChartTypeIcon } from '../../components/ChartTypeIcon';
import { ErrorState } from '../../components/ErrorState';
import { SkeletonBar } from '../../components/Skeleton';
import { plural, t } from '../../i18n';
import { foldName, matchScore, searchWords } from '../find/matching';
import { formatNumber } from '../dashboards/charts/format';
import { useGridShape } from '../workspace/data/grids';
import { CHART_TYPE_LABEL } from '../editor/chartTypes';
import { LIST_COLUMNS } from './spans';
import { agoWords } from './when';

/** The folder's questions, asked for only when it says it has some. */
export function useFolderQuestions(folder: WorkspaceFolder) {
  const count = folder.question_count ?? 0;
  return { count, query: useQuery({ ...questionListQuery(folder.id), enabled: count > 0 }) };
}

/** The questions whose names hold the text; all of them when the text is empty. */
export function questionsMatching(questions: readonly QuestionSummary[], text: string): readonly QuestionSummary[] {
  const words = searchWords(text);
  return words.length === 0 ? questions : questions.filter((question) => matchScore(foldName(question.title), words) !== null);
}

/** "On 2 dashboards · updated yesterday", in the question's own gender. */
function Meta({ question }: { question: QuestionSummary }) {
  const count = question.dashboard_count;
  const facts = [
    count === 0 ? t('question.on_no_board') : plural('question.on_boards', count, formatNumber(count)),
    t('question.updated').replace('{when}', agoWords(question.updated_at)),
  ];
  return (
    // Each fact has the dot before it, which is cut off where a line starts, so a narrow tile breaks between the two and no dot hangs.
    <small className="overflow-x-clip text-label text-muted">
      <span className="-ms-3.5 flex flex-wrap">
        {facts.map((fact) => (
          <span key={fact} className="relative ps-3.5 before:absolute before:start-0 before:w-3.5 before:text-center before:content-['·']">{fact}</span>
        ))}
      </span>
    </small>
  );
}

function Row({ question, cell }: { question: QuestionSummary; cell: string }) {
  return (
    <li className={`${cell} flex min-w-0 items-start gap-2.5 p-3 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:-outline-offset-2 has-[a:focus-visible]:outline-accent`}>
      <span title={t(CHART_TYPE_LABEL[question.chart_type])} className="mt-1 text-muted">
        <ChartTypeIcon type={question.chart_type} />
        <span className="sr-only">{t(CHART_TYPE_LABEL[question.chart_type])}</span>
      </span>
      <span className="flex min-w-0 flex-col">
        <Link
          to={`/questions/${String(question.id)}`}
          className="line-clamp-2 text-title-card font-medium text-ink no-underline outline-none after:absolute after:inset-0 after:content-['']"
        >
          {question.title}
        </Link>
        <Meta question={question} />
      </span>
    </li>
  );
}

function Rows({ count }: { count: number }) {
  const { grid, cell } = useGridShape();
  return (
    <div role="status" aria-label={t('state.loading')} aria-busy="true">
      <ul className={`${grid} ${LIST_COLUMNS}`}>
        {Array.from({ length: Math.min(count, 6) }, (_, index) => (
          <li key={index} className={`${cell} flex flex-col gap-2.5 p-3`}>
            <SkeletonBar className="w-3/5" />
            <SkeletonBar className="h-2 w-2/5" />
          </li>
        ))}
      </ul>
    </div>
  );
}

interface FolderQuestionsProps {
  count: number;
  query: UseQueryResult<QuestionSummary[]>;
  /** The page's filter text. */
  filter: string;
}

/** "الأسئلة", under the folder's dashboards; nothing for a folder with none. */
export function FolderQuestions({ count, query, filter }: FolderQuestionsProps) {
  const { grid, cell } = useGridShape();
  const shown = query.data === undefined ? undefined : questionsMatching(query.data, filter);
  if (count === 0 || (filter.trim() !== '' && shown?.length === 0)) {
    return null;
  }
  return (
    <section aria-labelledby="folder-questions" className="mt-6.5">
      <h2 id="folder-questions" className="mb-2.5 text-title font-semibold">
        {t('question.section')}
        <span className="ms-2 font-figure text-figure-small font-normal text-muted">{formatNumber(query.data?.length ?? count)}</span>
      </h2>
      {query.isPending && <Rows count={count} />}
      {query.isError && <ErrorState error={query.error} onRetry={() => void query.refetch()} />}
      {/* The folder's count can be older than the list. */}
      {query.data?.length === 0 && <p className="text-control text-muted">{t('question.none_in_folder')}</p>}
      {shown !== undefined && shown.length > 0 && (
        <ul className={`${grid} ${LIST_COLUMNS}`}>
          {shown.map((question) => (
            <Row key={question.id} question={question} cell={cell} />
          ))}
        </ul>
      )}
    </section>
  );
}
