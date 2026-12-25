import type { VisualConfig } from '../../api/types';
import { Button } from '../../components/Button';
import { TableEditing } from '../../components/ColumnResize';
import { DataTable } from '../../components/DataTable';
import { Skeleton } from '../../components/Skeleton';
import { plural, t } from '../../i18n';
import { formatNumber } from '../dashboards/charts/format';
import { RunFailure } from './RunFailure';
import type { Preview } from './usePreview';

// The preview's cap on plain rows.
const MOST = 100;

interface MarkRowsProps {
  title: string;
  visual: VisualConfig;
  preview: Preview;
  onBack: () => void;
  onRun: () => void;
}

/** The rows a pressed mark was made of, in the drawing's place: the way back, whose rows they are, and the rows. */
export function MarkRows({ title, visual, preview, onBack, onRun }: MarkRowsProps) {
  const { result, error } = preview;
  const count = result?.rows.length ?? 0;
  return (
    // A head there sets the question's own columns, which these are not.
    <TableEditing.Provider value={null}>
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 px-6 py-3 max-phone:px-4">
        <h3 className="min-w-0 text-title font-semibold wrap-anywhere">{title}</h3>
        {result !== null && <span className="text-label text-muted">{count < MOST ? plural('table.rows', count, formatNumber(count)) : t('builder.first_rows')}</span>}
        <Button autoFocus onClick={onBack} className="ms-auto max-phone:h-11">{t('builder.drill_back')}</Button>
      </div>
      {error !== null ? <RunFailure error={error} leads onRerun={onRun} />
        : result === null ? <div className="px-6 max-phone:px-4"><Skeleton lines={5} /></div>
          : <DataTable result={result} columns={visual.table_columns} money={visual.money} variant="card" footer={false} />}
    </TableEditing.Provider>
  );
}
