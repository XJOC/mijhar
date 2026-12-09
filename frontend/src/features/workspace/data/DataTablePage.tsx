import { useParams } from 'react-router';

import { parseProjectId } from '../../explorer/schema';
import { TablePage } from '../../explorer/TablePage';
import { DataCrumbs } from './DataCrumbs';

/** `/data/:id/:table`: the table as it was, under the trail that leads back to its database. */
export function DataTablePage() {
  const projectId = parseProjectId(useParams().id);
  return (
    <div className="flex flex-col gap-3">
      {projectId !== null && <DataCrumbs projectId={projectId} />}
      <TablePage />
    </div>
  );
}
