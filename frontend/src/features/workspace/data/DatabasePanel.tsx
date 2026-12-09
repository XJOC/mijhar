import { Link } from 'react-router';

import type { WorkspaceProject } from '../../../api/types';
import { Button } from '../../../components/Button';
import { SkeletonBar } from '../../../components/Skeleton';
import { plural, t } from '../../../i18n';
import { formatNumber } from '../../dashboards/charts/format';
import { useBuilderSchema } from '../../builder/useBuilderData';
import { Monogram } from '../Monogram';
import { summarize } from './dataModel';
import { seamedCellClass } from './grids';

function Largest({ names }: { names: readonly string[] }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-label text-muted">{t('data.largest')}</span>
      {names.map((name) => (
        <bdi key={name} dir="ltr" className="max-w-full truncate rounded-sm border border-seam px-1.5 font-mono text-mono-small text-ink-2">
          {name}
        </bdi>
      ))}
    </div>
  );
}

function Details({ project, engine }: { project: WorkspaceProject; engine: string | null }) {
  // The schema entry the builder and the table pages share, kept five minutes. Asked for each
  // database on its own, so one that fails does not hide the rest.
  const schema = useBuilderSchema(project.id, true);
  if (schema.isPending) {
    return (
      <div role="status" aria-label={t('state.loading')} className="flex flex-col gap-2.5">
        <SkeletonBar className="w-1/2" />
        <SkeletonBar className="w-4/5" />
      </div>
    );
  }
  if (schema.isError) {
    return (
      <div role="alert" className="relative z-10 flex flex-col items-start gap-2 text-label text-muted">
        {t('data.tables_failed')}
        <Button onClick={() => void schema.refetch()}>{t('action.retry')}</Button>
      </div>
    );
  }
  const { tableCount, largest } = summarize(schema.data.tables);
  return (
    <>
      <p className="text-label text-muted">
        {engine !== null && <span className="font-mono text-mono-small">{engine} · </span>}
        {plural('data.tables_count', tableCount, formatNumber(tableCount))}
      </p>
      {tableCount === 0 ? <p className="text-label text-muted">{t('explorer.no_tables')}</p> : <Largest names={largest} />}
    </>
  );
}

/** One database of the data map. The name's link stretches over the panel, so the whole panel opens it. */
export function DatabasePanel({ project, engine }: { project: WorkspaceProject; engine: string | null }) {
  return (
    <li className={`${seamedCellClass} flex flex-col gap-3 p-4`}>
      <div className="flex items-center gap-3">
        <Monogram name={project.name} size="lg" />
        <h2 className="min-w-0 text-title font-semibold">
          <Link to={`/data/${String(project.id)}`} className="block truncate text-ink no-underline after:absolute after:inset-0 after:content-['']">
            {project.name}
          </Link>
        </h2>
      </div>
      <Details project={project} engine={engine} />
    </li>
  );
}
