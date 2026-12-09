import { useParams } from 'react-router';

import { NotFound } from '../../components/ErrorState';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { ExplorerQueryView, UnknownTable } from './ExplorerQueryView';
import { useLabelIndex } from './labelsQuery';
import { findTable, parseProjectId, useSchema } from './schema';
import { TableView } from './TableView';

export function TablePage() {
  const params = useParams();
  const projectId = parseProjectId(params.id);
  const name = params.table ?? '';
  const schema = useSchema(projectId ?? 0, projectId !== null);
  const labels = useLabelIndex(projectId ?? 0, schema.data, projectId !== null);

  if (projectId === null || name === '') {
    return <NotFound message={t('page.not_found')} />;
  }
  return (
    <ExplorerQueryView query={schema} projectId={projectId} loading={<Skeleton lines={10} />}>
      {(data) => {
        const table = findTable(data, name);
        // Keyed by name, so a jump to another table starts from a fresh view.
        return table === undefined ? (
          <UnknownTable projectId={projectId} />
        ) : (
          <TableView key={table.name} projectId={projectId} table={table} labels={labels} />
        );
      }}
    </ExplorerQueryView>
  );
}
