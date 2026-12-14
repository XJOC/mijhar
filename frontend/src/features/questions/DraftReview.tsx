import { useState } from 'react';

import { questionKeys } from '../../api/questions';
import type { DashboardFilter } from '../../api/types';
import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { RequestError } from '../../components/form';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { useAdminMutation } from '../admin/adminQueries';
import { columnSpan, rowSpan } from '../dashboards/grid';
import { CHART_TYPE_LABEL } from '../editor/chartTypes';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { importDraft, type DraftBody, type ReviewedDraft } from './draftApi';

type Placement = DraftBody['placements'][number];

const CODE = 'rounded-sm bg-bg p-2 font-mono text-mono-small whitespace-pre-wrap';

function Filters({ filters }: { filters: DashboardFilter[] }) {
  if (filters.length === 0) return null;
  return (
    <div className="text-label text-ink-2">
      <h4 className="font-medium">{t('export.summary_filters')}</h4>
      {filters.map((filter) => (
        <p key={filter.name}>
          <bdi>{filter.label}</bdi> · <bdi className="font-mono">{filter.name}</bdi> · {t(`filters.kind_${filter.kind}`)}
          {filter.multiple && <> · {t('filters.multiple')}</>}
          {filter.range_to !== undefined && <> → <bdi>{filter.range_to}</bdi></>}
          {filter.allowed_values.map((value, index) => <bdi className="ms-1 rounded-sm bg-panel-2 px-1" key={index}>{value}</bdi>)}
        </p>
      ))}
    </div>
  );
}

function Layout({ places }: { places: Placement[] }) {
  return (
    <figure>
      <figcaption className="mb-1.5 text-label text-ink-2">{t('draft.layout')}</figcaption>
      <div aria-hidden="true" className="grid grid-cols-24 auto-rows-5 gap-px overflow-hidden rounded-sm border border-seam bg-seam">
        {places.map((place, index) => (
          <span
            key={place.question_ref}
            className={`${columnSpan(place.width)} ${rowSpan(place.height)} grid place-items-center overflow-hidden bg-panel-2 text-label-small text-ink-2`}
          >
            {index + 1}
          </span>
        ))}
      </div>
    </figure>
  );
}

interface QuestionProps {
  place: Placement;
  question: DraftBody['questions'][number];
  number: number;
  seen: boolean;
  onRead: () => void;
}

function Question({ place, question, number, seen, onRead }: QuestionProps) {
  const size = t('draft.size').replace('{width}', String(place.width)).replace('{height}', String(place.height));
  return (
    <details
      className="rounded-md border border-seam"
      onToggle={(event) => { if (event.currentTarget.open && !seen) onRead(); }}
    >
      <summary className="cursor-pointer rounded-md px-3 py-2 text-control hover:bg-panel-2">
        <span className="font-medium">{number}. <bdi>{question.title}</bdi></span>
        {seen && <span className="ms-2 text-label-small text-accent">{t('draft.seen')}</span>}
        <span className="block text-label-small text-muted">{t(CHART_TYPE_LABEL[question.chart_type])} · {size}</span>
      </summary>
      <div className="flex flex-col gap-2 px-3 pb-3">
        <pre dir="ltr" className={CODE}>{question.sql_query}</pre>
        <h4 className="text-label font-medium text-ink-2">{t('draft.chart')}</h4>
        <pre dir="ltr" className={CODE}>{JSON.stringify(question.visual_config, null, 2)}</pre>
        <Filters filters={question.filters} />
      </div>
    </details>
  );
}

interface ReviewProps {
  preview: ReviewedDraft;
  onBack: () => void;
  onClose: (opened: string | null) => void;
}

export function DraftReview({ preview, onBack, onClose }: ReviewProps) {
  const { draft, project_name, folder_name } = preview;
  const { dashboard, questions, placements } = draft;
  const places = [...placements].sort((a, b) => a.position - b.position);
  const [seen, setSeen] = useState(() => new Set<string>());
  const save = useAdminMutation(importDraft, [WORKSPACE_TREE_KEY, questionKeys.all]);
  const ready = seen.size === questions.length && !save.isPending;

  function submit() {
    if (ready) save.mutate(preview, { onSuccess: (result) => onClose(`/dashboards/${String(result.dashboard_id)}`) });
  }

  return (
    <Dialog
      title={t('draft.review')}
      busy={save.isPending}
      onClose={() => onClose(null)}
      onSubmit={submit}
      actions={
        <>
          <Button onClick={onBack} disabled={save.isPending}>{t('draft.back')}</Button>
          <Button type="submit" variant="primary" disabled={!ready}>{save.isPending ? t('form.saving') : t('draft.approve')}</Button>
        </>
      }
    >
      <div className="flex flex-col gap-2.5 [overflow-wrap:anywhere]">
        <div>
          <h3 dir="auto" className="font-semibold">{dashboard.title}</h3>
          {dashboard.description && <p dir="auto" className="text-control text-ink-2">{dashboard.description}</p>}
          <p className="mt-1 text-label">{t('question.folder')} · <bdi>{folder_name}</bdi></p>
          <p className="text-label">{t('editor.database')} · <bdi>{project_name}</bdi> ({draft.engine})</p>
        </div>
        <p className="rounded-sm bg-panel-2 p-2.5 text-control">{t('draft.visibility')}</p>
        <Filters filters={dashboard.filters} />
        <Layout places={places} />
        <p className="text-control text-ink-2">{t('draft.open_all')}</p>
        {places.map((place, index) => {
          const question = questions.find((q) => q.ref === place.question_ref);
          return question && (
            <Question key={question.ref} question={question} place={place} number={index + 1}
              seen={seen.has(question.ref)} onRead={() => setSeen((old) => new Set(old).add(question.ref))} />
          );
        })}
      </div>
      {save.isPending && <Skeleton lines={2} />}
      <RequestError error={save.error} />
    </Dialog>
  );
}
