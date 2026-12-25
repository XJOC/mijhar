// `/questions/:id`: the question alone, run with the filters its address holds, and the dashboards that show it.

import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useParams, useSearchParams } from 'react-router';

import { questionQuery, questionRunQuery, runPath } from '../../api/questions';
import type { ChartType, QueryResult, Question } from '../../api/types';
import { NotFound } from '../../components/ErrorState';
import { QueryView } from '../../components/QueryView';
import { Skeleton, SkeletonBar } from '../../components/Skeleton';
import { t } from '../../i18n';
import { isKpiLike, isLoneFigure, numbersShown } from '../dashboards/cardKind';
import { answerForms } from '../dashboards/charts/forms';
import { FilterBar } from '../dashboards/FilterBar';
import { readFilterValues, writeFilterValues } from '../dashboards/filters';
import { FormSwitch } from '../dashboards/FormSwitch';
import { LINE_ACTION } from '../dashboards/cardTools';
import { headerPeriod } from '../dashboards/headerPeriod';
import { RefreshAction } from '../dashboards/RefreshAction';
import { useBoardLayout } from '../dashboards/useBoardLayout';
import { filesOf } from '../results/resultFile';
import { useResultTools } from '../results/useResultTools';
import { QuestionDashboards } from './QuestionDashboards';
import { QuestionHeader } from './QuestionHeader';
import { AnswerFacts, QuestionResult } from './QuestionResult';
import { SubjectContext } from './words';

const VIEW_PARAM = 'view';

// The first screen: the header, the filters and the stage, which takes what is left of the window. A seamed stage
// runs into the page's bottom padding, so its edge is the window's.
const FIRST_SCREEN = 'flex min-h-full flex-col data-[shape=seamed]:min-h-[calc(100%+var(--spacing)*6)] max-phone:min-h-0 max-phone:data-[shape=seamed]:min-h-0';
// A lone figure is a band of its own height, so what the page says next follows it at once.
const FIGURE_SCREEN = 'flex flex-col';

function Loading() {
  const shape = useBoardLayout();
  return (
    <div data-shape={shape} className={FIRST_SCREEN}>
      <SkeletonBar className="mt-1 mb-2.25 h-4 w-44 max-phone:mt-4 max-phone:mb-4.5" />
      <div className="flex min-h-10 items-center">
        <SkeletonBar className="h-8 w-72 max-w-full" />
      </div>
      <SkeletonBar className="mt-3 h-12 phone:hidden" />
      <div className="my-3 flex min-h-control items-center max-phone:min-h-11">
        <SkeletonBar className="h-4 w-20" />
      </div>
      <div
        data-shape={shape}
        className="answer-stage flex-1 bg-panel p-4 data-[shape=seamed]:-mx-6 data-[shape=seamed]:border-y data-[shape=seamed]:border-seam max-phone:min-h-80 max-phone:data-[shape=seamed]:-mx-3.5"
      >
        <Skeleton lines={6} />
      </div>
    </div>
  );
}

/**
 * How the answer is drawn, kept in the address so a copied link opens what was on the screen: the question's own
 * drawing, another its result reads well in, or its rows.
 */
function useForm(question: Question, result: QueryResult | undefined) {
  const [params, setParams] = useSearchParams();
  const own = question.chart_type;
  const forms = useMemo(() => answerForms(own, question.visual_config, result), [own, question.visual_config, result]);
  // A table needs no switch, a table of one cell says nothing, and a filter of the same name owns the parameter.
  const offered = own !== 'table' && !isLoneFigure(question) && !question.filters.some((filter) => filter.name === VIEW_PARAM);
  const asked = params.get(VIEW_PARAM);
  const form = (offered ? forms.find((one) => one === asked) : undefined) ?? own;
  function change(next: ChartType) {
    const address = new URLSearchParams(params);
    if (next === own) {
      address.delete(VIEW_PARAM);
    } else {
      address.set(VIEW_PARAM, next);
    }
    setParams(address, { replace: true });
  }
  return { form, forms: offered ? forms : [], change };
}

function Loaded({ question }: { question: Question }) {
  const [params, setParams] = useSearchParams();
  const applied = useMemo(() => readFilterValues(question.filters, params), [question.filters, params]);
  const run = useQuery(questionRunQuery(question.id, applied));
  const tools = useResultTools({
    named: true,
    // A failed refresh keeps the older rows in the cache and draws the error in their place.
    result: run.isSuccess ? run.data : null,
    files: filesOf(runPath(question.id), { filters: applied }),
    title: question.title,
    visual: question.visual_config,
  });
  const shape = useBoardLayout();
  const view = useForm(question, run.data);
  const period = useMemo(() => headerPeriod(view.form, question.visual_config, run.data), [view.form, question.visual_config, run.data]);
  const filtered = Object.values(applied).some((values) => values.length > 0);
  const clear = filtered ? () => setParams(writeFilterValues(question.filters, {}, params)) : undefined;
  return (
    <>
      <div data-shape={shape} className={isLoneFigure(question) && numbersShown(question, run.data) === 0 ? FIGURE_SCREEN : FIRST_SCREEN}>
        <QuestionHeader question={question} result={tools.buttons} />
        {tools.notice}
        <div className="my-3 flex min-h-control flex-wrap items-center gap-x-3 gap-y-2 [&>form]:m-0">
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
          {view.forms.length > 0 && <FormSwitch form={view.form} forms={view.forms} visual={question.visual_config} result={run.data} onChange={view.change} className="phone:order-1" />}
          {/* On a phone these two are the line over the answer; above it they stand at the ends of the filters' line. */}
          <div className="contents max-phone:flex max-phone:w-full max-phone:items-center">
            <AnswerFacts run={run} period={period} counted={!isKpiLike(view.form)} />
            <RefreshAction
              at={run.isSuccess ? run.dataUpdatedAt : null}
              covers={t('widget.refresh')}
              busy={run.isFetching}
              onRefresh={() => void run.refetch()}
              className={`${LINE_ACTION} phone:order-2 max-phone:-me-2.75 max-phone:ms-auto ${view.forms.length > 0 ? '' : 'ms-auto'}`}
            />
          </div>
        </div>
        <QuestionResult question={question} run={run} form={view.form} shape={shape} onClearFilters={clear} />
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
