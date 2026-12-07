import { useMutation } from '@tanstack/react-query';

import { Button } from '../../components/Button';
import { t } from '../../i18n';
import { ExportNotice } from '../dashboards/ExportNotice';
import { exportTableCsv } from './exportTable';
import type { TableState } from './tableState';

interface TableExportProps {
  projectId: number;
  table: string;
  state: TableState;
}

/** The export button, then why it failed or that the file holds only the first rows. */
export function TableExport({ projectId, table, state }: TableExportProps) {
  const exported = useMutation({ mutationFn: () => exportTableCsv(projectId, table, state) });
  return (
    <>
      <Button onClick={() => exported.mutate()} disabled={exported.isPending}>
        {exported.isPending ? t('explorer.exporting') : t('explorer.export_csv')}
      </Button>
      <ExportNotice exported={exported} />
    </>
  );
}
