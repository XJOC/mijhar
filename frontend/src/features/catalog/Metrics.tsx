import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';

import { listMetrics } from '../../api/catalog';
import type { Metric, Model } from '../../api/catalogTypes';
import { ApiError } from '../../api/client';
import { Button } from '../../components/Button';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { MetricEditor, metricAction, unitLabel } from './MetricEditor';
import { formulaIssue, moneyFields } from './metricDraft';
import { PlaceMetric } from './PlaceMetric';

type Props = { model: Model; folderId: number; admin: boolean };
type Selection =
  | { mode: 'create' }
  | { mode: 'edit' | 'place' | 'published'; id: number }
  | { mode: 'failure'; conflict: boolean };

export function Metrics(props: Props) {
  const { model, folderId, admin } = props;
  if (!model.active || model.revision < 1) return <p role="alert">{t('metricsUi.inactive')}</p>;
  const scope = [model.id, model.revision, folderId, admin].join('-');
  return <MetricCatalog key={scope} {...props} />;
}

function MetricCatalog({ model, folderId, admin }: Props) {
  const client = useQueryClient();
  const [selection, select] = useState<Selection | null>(null);
  const restore = useRef<string | null>(null);
  const list = useQuery({
    queryKey: ['catalog', 'metrics', model.id, model.revision, folderId, admin],
    queryFn: ({ signal }) => listMetrics(model.id, folderId, signal),
    gcTime: 0,
    retry: false,
    refetchOnMount: 'always',
  });
  const failed = useCallback((error: unknown) => {
    select({ mode: 'failure', conflict: error instanceof ApiError && error.status === 409 });
  }, []);
  function reload() {
    select(null);
    void client.invalidateQueries({ queryKey: ['catalog', 'home'] });
    void list.refetch();
  }
  function back() {
    if (selection && 'id' in selection) restore.current = selection.mode === 'place' ? 'place' + selection.id : 'edit' + selection.id;
    else restore.current = 'create';
    select(null);
  }
  function published(metric: Metric) {
    select({ mode: 'published', id: metric.id });
    void list.refetch();
  }
  function focus(button: HTMLButtonElement | null) {
    if (button && restore.current === button.value) {
      restore.current = null;
      button.focus();
    }
  }

  if (list.isPending || list.fetchStatus !== 'idle') return <Skeleton />;
  if (list.isError || selection?.mode === 'failure') {
    const conflict = selection?.mode === 'failure' ? selection.conflict : list.error instanceof ApiError && list.error.status === 409;
    return <Unavailable conflict={conflict} retry={reload} />;
  }
  const metric = selection && 'id' in selection ? list.data.find(item => item.id === selection.id) : null;
  if (metric === undefined || list.data.some(item => item.model_id !== model.id)) {
    return <Unavailable retry={reload} />;
  }
  if (metric && selection?.mode !== 'edit' && (metric.active === false || formulaIssue(metric.formula, model.definition.fields))) {
    return <Unavailable retry={reload} />;
  }
  if (selection?.mode === 'place' && metric) {
    return <PlaceMetric metric={metric} model={model} folderId={folderId} onDone={back} onCancel={back} />;
  }
  if (selection && admin) {
    return (
      <MetricEditor key={[selection.mode, metric?.id, metric?.revision].join('-')} model={model} metric={metric} saved={selection.mode === 'published'}
        onBack={back} onFailure={failed} onSaved={published} />
    );
  }
  return <MetricList model={model} admin={admin} items={list.data} select={select} focus={focus} />;
}

function Unavailable({ conflict, retry }: { conflict?: boolean; retry: () => void }) {
  return (
    <div className="flex flex-col items-start gap-3 text-body" role="alert">
      <p>{t(conflict ? 'metricsUi.conflict' : 'metricsUi.unavailable')}</p>
      <Button className={metricAction} onClick={retry}>{t('action.retry')}</Button>
    </div>
  );
}

type ListProps = Pick<Props, 'model' | 'admin'> & {
  items: Metric[];
  select: (choice: Selection) => void;
  focus: (button: HTMLButtonElement | null) => void;
};

export function MetricList({ model, admin, items, select, focus }: ListProps) {
  const fields = moneyFields(model.definition.fields);
  const visible = admin ? items : items.filter(item => item.active !== false);
  const ready = fields.some(field => fields.some(other => other.key !== field.key && other.unit === field.unit));
  return (
    <section className="flex min-w-0 flex-col gap-3 text-body wrap-anywhere">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-title font-semibold">{t('metricsUi.title')}</h2>
        {admin && ready && (
          <Button ref={focus} value="create" className={metricAction} variant="primary" onClick={() => select({ mode: 'create' })}>
            {t('metricsUi.create')}
          </Button>
        )}
      </div>
      {admin && !ready && <p>{t('metricsUi.needMoney')}</p>}
      {visible.length === 0 && (!admin || ready) && (
        <p className="text-ink-2">{t(admin ? 'metricsUi.emptyAdmin' : 'metricsUi.empty')}</p>
      )}
      {visible.length > 0 && (
        <ul className="divide-y divide-seam rounded-md border border-seam bg-panel">
          {visible.map(metric => (
            <MetricRow key={metric.id} metric={metric} admin={admin} select={select} focus={focus}
              invalid={!!formulaIssue(metric.formula, fields)} />
          ))}
        </ul>
      )}
    </section>
  );
}

function MetricRow({ metric, invalid, admin, select, focus }: Pick<ListProps, 'admin' | 'select' | 'focus'> & {
  metric: Metric; invalid: boolean;
}) {
  const stopped = metric.active === false;
  const canPlace = !stopped && !invalid;
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 p-4 max-phone:p-3">
      <div className="min-w-0">
        <h3 className="text-title-card font-semibold"><bdi>{metric.name}</bdi></h3>
        <p className="text-control text-ink-2">
          {unitLabel(metric.formula.unit)} · {t(stopped ? 'metricStatus.stoppedVersion' : 'metricsUi.revision')}{' '}
          <bdi className="font-figure">{metric.revision}</bdi>
        </p>
        {invalid && <p className="text-body text-down">{t(admin ? 'metricStatus.repair' : 'metricsUi.inactive')}</p>}
      </div>
      {(admin || canPlace) && (
        <div className="flex flex-wrap gap-2" role="group" aria-label={metric.name}>
          {admin && (
            <Button ref={focus} value={'edit' + metric.id} className={metricAction}
              onClick={() => select({ mode: 'edit', id: metric.id })}>
              {t('metricsUi.edit')}
            </Button>
          )}
          {canPlace && (
            <Button ref={focus} value={'place' + metric.id} className={metricAction}
              onClick={() => select({ mode: 'place', id: metric.id })}>
              {t('metricsUi.place')}
            </Button>
          )}
        </div>
      )}
    </li>
  );
}
