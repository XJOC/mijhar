import type { Missing } from './missing';
import type { OpenPanel } from './panelState';
import { ROWS, useDraggedColumn } from './RowDrop';
import { BreakdownRow, ConditionRow, MeasureRow, SortRow } from './StepChoices';

export interface RowsProps {
  openKey: string | null;
  onOpen: OpenPanel;
  missing: Missing[];
}

/** "احسب", "قسّم حسب", "احصر في", "رتّب". */
export function QuestionRows(props: RowsProps) {
  const moving = useDraggedColumn();
  return (
    <div className={ROWS}>
      <MeasureRow {...props} moving={moving} />
      <BreakdownRow {...props} moving={moving} />
      <ConditionRow {...props} moving={moving} />
      <SortRow {...props} moving={moving} />
    </div>
  );
}
