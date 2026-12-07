import { Link } from 'react-router';

import { apiSend } from '../../../api/client';
import type { FilterValues, Widget } from '../../../api/types';
import { Button, buttonClass, IconButton } from '../../../components/Button';
import { ConfirmAction } from '../../../components/ConfirmAction';
import { Icon } from '../../../components/icons';
import { plural, t } from '../../../i18n';
import { useAdminMutation } from '../../admin/adminQueries';
import { CHART_TYPE_LABEL } from '../../editor/chartTypes';
import { WORKSPACE_TREE_KEY } from '../../workspace/useWorkspaceTree';
import { formatNumber } from '../charts/format';
import { formatRunTime } from '../runTime';
import { dashboardQueryKey } from '../useDashboard';
import { useWidgetRun } from '../useWidgetRun';
import { ResultPreview } from './ResultPreview';
import { SqlBlock } from './SqlBlock';

interface InspectorBodyProps {
  widget: Widget;
  filters: FilterValues;
  source: string;
  onClose: () => void;
}

function Meta({ widget, filters, source }: Omit<InspectorBodyProps, 'onClose'>) {
  // The same cache entry as the card, so the inspector sends no query of its own.
  const run = useWidgetRun(widget.id, filters);
  return (
    <>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.75 text-label">
        <dt className="text-muted">{t('inspector.source')}</dt>
        <dd className="text-end text-ink-2">{source}</dd>
        <dt className="text-muted">{t('inspector.rows')}</dt>
        <dd className="text-end text-ink-2">
          <span className="font-mono text-figure">{run.isSuccess ? formatNumber(run.data.rows.length) : '–'}</span>
          {run.data?.truncated === true && <span className="ms-1.5 text-muted">{t('inspector.truncated')}</span>}
        </dd>
        <dt className="text-muted">{t('inspector.last_run')}</dt>
        <dd className="text-end text-ink-2">
          <span dir="ltr" className="font-mono text-figure">
            {run.isSuccess ? formatRunTime(run.dataUpdatedAt) : '–'}
          </span>
        </dd>
      </dl>
      {run.isSuccess && run.data.rows.length > 0 && <ResultPreview result={run.data} />}
      <div className="flex gap-2 *:flex-1">
        <Link
          to={`/admin/widgets/${String(widget.id)}?dashboard=${String(widget.dashboard_id)}`}
          className={`${buttonClass('primary')} no-underline`}
        >
          <Icon name="sql" />
          {t('inspector.open_editor')}
        </Link>
        <Button onClick={() => void run.refetch()} disabled={run.isFetching}>
          <Icon name="play" />
          {t('inspector.run')}
        </Button>
      </div>
    </>
  );
}

/** The selected card's query, what its last run returned, and the way to edit or delete it. */
export function InspectorBody({ widget, filters, source, onClose }: InspectorBodyProps) {
  const remove = useAdminMutation(
    () => apiSend<never>('DELETE', `/admin/widgets/${String(widget.id)}`),
    [dashboardQueryKey(widget.dashboard_id), WORKSPACE_TREE_KEY],
  );
  return (
    <div className="flex flex-1 animate-swap flex-col">
      <header className="flex items-start gap-2 px-4 pt-3.5">
        <div className="min-w-0 flex-1">
          <h2 className="text-title font-semibold">{widget.title}</h2>
          <p className="mt-0.5 text-label text-muted">
            {t(CHART_TYPE_LABEL[widget.chart_type])}، {plural('inspector.width', widget.width, formatNumber(widget.width))}
          </p>
        </div>
        <IconButton label={t('inspector.close')} onClick={onClose} className="hidden max-sheet:grid">
          <Icon name="close" />
        </IconButton>
      </header>
      <div className="flex flex-col gap-4 px-4 pt-3.5">
        <SqlBlock sql={widget.sql_query ?? ''} label={t('inspector.sql')} />
        <Meta widget={widget} filters={filters} source={source} />
      </div>
      <div className="mt-6 flex flex-1 flex-wrap items-end justify-between gap-3 border-t border-seam p-4">
        <p className="text-label text-muted">{t('inspector.delete_note')}</p>
        <ConfirmAction
          label={t('inspector.delete')}
          question={t('widgets.delete_question')}
          pending={remove.isPending}
          error={remove.error}
          onConfirm={() => remove.mutate(undefined)}
        />
      </div>
    </div>
  );
}
