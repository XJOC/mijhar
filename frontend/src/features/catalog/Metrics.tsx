import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';

import { listMetrics } from '../../api/catalog';
import type { Metric, Model } from '../../api/catalogTypes';
import { ApiError } from '../../api/client';
import { Button } from '../../components/Button';
import { Icon, type IconName } from '../../components/icons';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { LINE_ACTION } from '../dashboards/cardTools';
import { useGridShape } from '../workspace/data/grids';
import { Part } from './catalogParts';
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

  if (list.isPending || list.fetchStatus !== 'idle') return <div className="basis-full"><Skeleton /></div>;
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
    return <Part className="basis-full"><PlaceMetric metric={metric} model={model} folderId={folderId} onDone={back} onCancel={back} /></Part>;
  }
  if (selection && admin) {
    return (
      <Part className="basis-full">
        <MetricEditor key={[selection.mode, metric?.id, metric?.revision].join('-')} model={model} metric={metric} saved={selection.mode === 'published'}
          onBack={back} onFailure={failed} onSaved={published} />
      </Part>
    );
  }
  return <MetricList model={model} admin={admin} items={list.data} select={select} focus={focus} />;
}

function Unavailable({ conflict, retry }: { conflict?: boolean; retry: () => void }) {
  return (
    <div className="flex basis-full flex-col items-start gap-3 text-body" role="alert">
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

/** The model's metrics as cards, each with what may be done with it in words. */
export function MetricList({ model, admin, items, select, focus }: ListProps) {
  const { grid, still } = useGridShape();
  const fields = moneyFields(model.definition.fields);
  const visible = admin ? items : items.filter(item => item.active !== false);
  const ready = fields.some(field => fields.some(other => other.key !== field.key && other.unit === field.unit));
  return (
    // No box of its own: the button ends the line of the page's tabs, and the rest takes the lines under it.
    <section className="contents">
      {admin && ready && (
        <Button ref={focus} value="create" className={`${metricAction} ms-auto max-phone:w-full`} variant="primary" onClick={() => select({ mode: 'create' })}>
          <Icon name="plus" />
          {t('metricsUi.create')}
        </Button>
      )}
      <div className="basis-full">
        <h2 className="sr-only">{t('metricsUi.title')}</h2>
        {admin && !ready && <Part><p>{t('metricsUi.needMoney')}</p></Part>}
        {visible.length === 0 && (!admin || ready) && (
          <Part><p className="text-ink-2">{t(admin ? 'metricsUi.emptyAdmin' : 'metricsUi.empty')}</p></Part>
        )}
        {visible.length > 0 && (
          <ul className={`${grid} grid-cols-2 max-phone:grid-cols-1`}>
            {visible.map(metric => (
              <MetricCard key={metric.id} metric={metric} admin={admin} select={select} focus={focus} cell={still}
                invalid={!!formulaIssue(metric.formula, fields)} />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function MetricCard({ metric, invalid, admin, select, focus, cell }: Pick<ListProps, 'admin' | 'select' | 'focus'> & {
  metric: Metric; invalid: boolean; cell: string;
}) {
  const stopped = metric.active === false;
  const canPlace = !stopped && !invalid;
  const action = (mode: 'edit' | 'place', icon: IconName, words: string) => (
    <button ref={focus} type="button" value={mode + String(metric.id)} className={LINE_ACTION} onClick={() => select({ mode, id: metric.id })}>
      <Icon name={icon} />
      {words}
    </button>
  );
  return (
    <li className={`${cell} flex min-w-0 flex-col gap-0.5 p-4.5`}>
      <h3 className="text-title-card font-semibold"><bdi>{metric.name}</bdi></h3>
      <p className="text-control text-ink-2">
        {unitLabel(metric.formula.unit)} · {t(stopped ? 'metricStatus.stoppedVersion' : 'metricsUi.revision')}{' '}
        <bdi className="font-figure">{metric.revision}</bdi>
      </p>
      {invalid && <p className="text-control text-down">{t(admin ? 'metricStatus.repair' : 'metricsUi.inactive')}</p>}
      {(admin || canPlace) && (
        <div className="-ms-2.75 -mb-1.5 mt-auto flex flex-wrap gap-0.5 pt-3" role="group" aria-label={metric.name}>
          {canPlace && action('place', 'gridPlus', t('metricsUi.place'))}
          {admin && action('edit', 'build', t('metricsUi.edit'))}
        </div>
      )}
    </li>
  );
}
