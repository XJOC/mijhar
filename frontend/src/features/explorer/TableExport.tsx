import { useMutation } from '@tanstack/react-query';

import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { NAMED_ACTION } from '../dashboards/cardTools';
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
      <button type="button" onClick={() => exported.mutate()} disabled={exported.isPending} className={NAMED_ACTION}>
        <Icon name="download" />
        {exported.isPending ? t('explorer.exporting') : t('explorer.export_csv')}
      </button>
      <ExportNotice exported={exported} />
    </>
  );
}
