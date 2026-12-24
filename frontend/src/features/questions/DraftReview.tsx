import { useMemo, useState } from 'react';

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
type DraftQuestion = DraftBody['questions'][number];
type Card = { place: Placement; question: DraftQuestion };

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
          {filter.allowed_values.map((value, index) => <bdi className="ms-1 rounded-xs bg-panel-2 px-1" key={index}>{value}</bdi>)}
        </p>
      ))}
    </div>
  );
}

function Layout({ cards }: { cards: Card[] }) {
  return (
    <figure>
      <figcaption className="mb-1.5 text-label text-ink-2">{t('draft.layout')}</figcaption>
      <div aria-hidden="true" className="grid grid-cols-24 auto-rows-5 gap-px overflow-hidden rounded-sm border border-seam bg-seam">
        {cards.map(({ place }, index) => (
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
  question: DraftQuestion;
  database: string | undefined;
  number: number;
  seen: boolean;
  onRead: () => void;
}

function Question({ place, question, database, number, seen, onRead }: QuestionProps) {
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
        {question.source !== undefined && (
          <span className="block text-label-small text-muted">
            {t('draft.source')} · <bdi>{question.source}</bdi> · {t('editor.database')} · <bdi>{database}</bdi> · <bdi dir="ltr">#{question.project_id}</bdi>
          </span>
        )}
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

function groupCards(draft: DraftBody) {
  const places = new Map(draft.placements.map((place) => [place.question_ref, place]));
  const groups = new Map<string | undefined, Card[]>();
  for (const question of draft.questions) {
    const place = places.get(question.ref);
    if (place === undefined) continue;
    const cards = groups.get(place.tab) ?? [];
    cards.push({ question, place });
    groups.set(place.tab, cards);
  }
  for (const cards of groups.values()) cards.sort((a, b) => a.place.position - b.place.position);
  return [...groups];
}

interface CardsProps {
  groups: ReturnType<typeof groupCards>;
  sources: ReadonlyMap<string, string>;
  seen: ReadonlySet<string>;
  onRead: (reference: string) => void;
}

function Cards({ groups, sources, seen, onRead }: CardsProps) {
  return groups.map(([tab, cards]) => (
    <section key={tab ?? ''} className="flex flex-col gap-2">
      {tab !== undefined && <h4 className="font-semibold"><bdi>{tab}</bdi></h4>}
      <Layout cards={cards} />
      {cards.map(({ place, question }, index) => (
        <Question key={question.ref} question={question} place={place} number={index + 1}
          database={question.source === undefined ? undefined : sources.get(question.source)}
          seen={seen.has(question.ref)} onRead={() => onRead(question.ref)} />
      ))}
    </section>
  ));
}

interface ReviewProps {
  preview: ReviewedDraft;
  onBack: () => void;
  onClose: (opened: string | null) => void;
}

export function DraftReview({ preview, onBack, onClose }: ReviewProps) {
  const { draft, project_name, folder_name } = preview;
  const { dashboard, questions } = draft;
  const firstQuestion = questions[0];
  const groups = useMemo(() => groupCards(draft), [draft]);
  const sources = new Map(preview.sources?.map(({ source, project_name: name }) => [source, name]));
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
          {draft.version === 1 && firstQuestion !== undefined && (
            <p className="text-label">
              {t('editor.database')} · <bdi>{project_name}</bdi> · <bdi dir="ltr">#{firstQuestion.project_id}</bdi> · {t(`projects.kind_${draft.engine}`)}
            </p>
          )}
        </div>
        <p className="rounded-sm bg-panel-2 p-2.5 text-control">{t('draft.visibility')}</p>
        <Filters filters={dashboard.filters} />
        <p className="text-control text-ink-2">{t('draft.open_all')}</p>
        <Cards groups={groups} sources={sources} seen={seen} onRead={(reference) => setSeen((old) => new Set(old).add(reference))} />
      </div>
      {save.isPending && <Skeleton lines={2} />}
      <RequestError error={save.error} />
    </Dialog>
  );
}
