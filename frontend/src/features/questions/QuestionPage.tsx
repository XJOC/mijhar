// `/questions/:id`: the question alone, run with the filters its address holds, and the dashboards that show it.

import { useQuery } from '@tanstack/react-query';
import { useMemo, type ReactNode } from 'react';
import { useParams, useSearchParams } from 'react-router';

import { questionQuery, questionRunQuery, runPath } from '../../api/questions';
import type { Question } from '../../api/types';
import { NotFound } from '../../components/ErrorState';
import { QueryView } from '../../components/QueryView';
import { Skeleton, SkeletonBar } from '../../components/Skeleton';
import { t } from '../../i18n';
import { isKpiLike } from '../dashboards/cardKind';
import { FilterBar } from '../dashboards/FilterBar';
import { readFilterValues, writeFilterValues } from '../dashboards/filters';
import { headerPeriod } from '../dashboards/headerPeriod';
import { useBoardLayout } from '../dashboards/useBoardLayout';
import { Segmented } from '../editor/Segmented';
import { filesOf } from '../results/resultFile';
import { useResultTools } from '../results/useResultTools';
import { QuestionDashboards } from './QuestionDashboards';
import { QuestionHeader } from './QuestionHeader';
import { QuestionResult, type View } from './QuestionResult';
import { SubjectContext } from './words';

const VIEWS: readonly View[] = ['chart', 'table'];
const VIEW_PARAM = 'view';

// The first screen: the header, the filters and the stage, which takes what is left of the window. A seamed stage
// runs into the page's bottom padding, so its edge is the window's.
const FIRST_SCREEN = 'flex min-h-full flex-col data-[shape=seamed]:min-h-[calc(100%+var(--spacing)*6)] max-phone:min-h-0 max-phone:data-[shape=seamed]:min-h-0';

function Loading() {
  const shape = useBoardLayout();
  return (
    <div data-shape={shape} className={FIRST_SCREEN}>
      <SkeletonBar className="h-option w-64" />
      <div
        data-shape={shape}
        className="answer-stage mt-3 flex-1 bg-panel p-4 data-[shape=seamed]:-mx-6 data-[shape=seamed]:border-y data-[shape=seamed]:border-seam max-phone:min-h-80 max-phone:data-[shape=seamed]:-mx-3.5"
      >
        <Skeleton lines={6} />
      </div>
    </div>
  );
}

/** "الرسم | الجدول", kept in the address so a copied link opens what was on the screen. A table needs no switch. */
function useView(question: Question): { view: View; control: ReactNode } {
  const [params, setParams] = useSearchParams();
  // A filter of the same name owns the parameter.
  // A table of one cell says nothing, so a lone figure has no switch and its line goes to the answer.
  const figure = isKpiLike(question.chart_type) && question.visual_config.kpi_mode !== 'series';
  const offered = question.chart_type !== 'table' && !figure && !question.filters.some((filter) => filter.name === VIEW_PARAM);
  const view: View = offered && params.get(VIEW_PARAM) === 'table' ? 'table' : 'chart';
  function change(next: View) {
    const address = new URLSearchParams(params);
    if (next === 'table') {
      address.set(VIEW_PARAM, next);
    } else {
      address.delete(VIEW_PARAM);
    }
    setParams(address, { replace: true });
  }
  const control = offered && (
    <div className="ms-auto [&_button]:h-10 [&_button]:px-4 [&_button]:text-control max-phone:[&_button]:h-11">
      <Segmented
        hideLabel
        label={t('question.view')}
        value={view}
        options={VIEWS}
        optionLabel={(option) => t(option === 'table' ? 'question.tab_table' : 'question.view_chart')}
        onChange={change}
      />
    </div>
  );
  return { view, control };
}

function Loaded({ question }: { question: Question }) {
  const [params, setParams] = useSearchParams();
  const applied = useMemo(() => readFilterValues(question.filters, params), [question.filters, params]);
  const run = useQuery(questionRunQuery(question.id, applied));
  const tools = useResultTools({
    phoneWords: true,
    result: run.data ?? null,
    files: filesOf(runPath(question.id), { filters: applied }),
    title: question.title,
  });
  const shape = useBoardLayout();
  const period = useMemo(() => headerPeriod(question.chart_type, question.visual_config, run.data), [question.chart_type, question.visual_config, run.data]);
  const { view, control } = useView(question);
  const filtered = Object.values(applied).some((values) => values.length > 0);
  const clear = filtered ? () => setParams(writeFilterValues(question.filters, {}, params)) : undefined;
  return (
    <>
      <div data-shape={shape} className={FIRST_SCREEN}>
        <QuestionHeader question={question} period={period} onRefresh={() => void run.refetch()} refreshing={run.isFetching} result={tools.buttons} />
        {tools.notice}
        <div className="my-3 flex flex-wrap items-center gap-x-3 gap-y-2 empty:my-1.5 [&>form]:m-0 [&>form]:flex-1">
          {question.filters.length > 0 && (
            // Keyed by the applied values, so going back or forward restarts the draft from them.
            <FilterBar
              key={JSON.stringify(applied)}
              owner={{ kind: 'questions', id: question.id }}
              filters={question.filters}
              applied={applied}
              onApply={(values) => setParams(writeFilterValues(question.filters, values, params))}
            />
          )}
          {control}
        </div>
        <QuestionResult question={question} run={run} view={view} shape={shape} onClearFilters={clear} />
      </div>
      <QuestionDashboards question={question} />
    </>
  );
}

export function QuestionPage() {
  const id = Number(useParams().id);
  const valid = Number.isSafeInteger(id) && id > 0;
  const question = useQuery({ ...questionQuery(id), enabled: valid });
  if (!valid) {
    return <NotFound message={t('state.not_found')} />;
  }
  return (
    <SubjectContext value="question">
      <QueryView query={question} loading={<Loading />}>
        {/* Keyed by the question, so a confirmation left open on one is not open on the next. */}
        {(data) => <Loaded key={data.id} question={data} />}
      </QueryView>
    </SubjectContext>
  );
}
