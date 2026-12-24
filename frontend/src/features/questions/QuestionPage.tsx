// `/questions/:id`: the question alone, run with the filters its address holds, and the dashboards that show it.

import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useParams, useSearchParams } from 'react-router';

import { questionQuery, questionRunQuery, runPath } from '../../api/questions';
import type { Question } from '../../api/types';
import { NotFound } from '../../components/ErrorState';
import { QueryView } from '../../components/QueryView';
import { Skeleton, SkeletonBar } from '../../components/Skeleton';
import { t } from '../../i18n';
import { FilterBar } from '../dashboards/FilterBar';
import { readFilterValues, writeFilterValues } from '../dashboards/filters';
import { filesOf } from '../results/resultFile';
import { useResultTools } from '../results/useResultTools';
import { QuestionDashboards } from './QuestionDashboards';
import { QuestionHeader } from './QuestionHeader';
import { QuestionResult } from './QuestionResult';
import { SubjectContext } from './words';

function Loading() {
  return (
    <div className="flex flex-col gap-3.5">
      <SkeletonBar className="h-option w-64" />
      <div className="rounded-md border border-seam bg-panel p-3.5">
        <Skeleton lines={6} />
      </div>
    </div>
  );
}

function Loaded({ question }: { question: Question }) {
  const [params, setParams] = useSearchParams();
  const applied = useMemo(() => readFilterValues(question.filters, params), [question.filters, params]);
  const run = useQuery(questionRunQuery(question.id, applied));
  const tools = useResultTools({
    // A failed refresh keeps the older rows in the cache and draws the error in their place.
    result: run.isSuccess ? run.data : null,
    files: filesOf(runPath(question.id), { filters: applied }),
    title: question.title,
    visual: question.visual_config,
  });
  const filtered = Object.values(applied).some((values) => values.length > 0);
  const clear = filtered ? () => setParams(writeFilterValues(question.filters, {}, params)) : undefined;
  return (
    <>
      <QuestionHeader question={question} onRefresh={() => void run.refetch()} refreshing={run.isFetching} result={tools.buttons} />
      {tools.notice}
      {question.filters.length > 0 ? (
        // Keyed by the applied values, so going back or forward restarts the draft from them.
        <FilterBar
          key={JSON.stringify(applied)}
          owner={{ kind: 'questions', id: question.id }}
          filters={question.filters}
          applied={applied}
          onApply={(values) => setParams(writeFilterValues(question.filters, values, params))}
        />
      ) : (
        <div className="h-4.5" />
      )}
      <QuestionResult question={question} run={run} onClearFilters={clear} />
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
