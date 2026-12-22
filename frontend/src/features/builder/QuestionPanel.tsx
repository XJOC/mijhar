import type { Missing } from './missing';
import type { OpenPanel } from './panelState';
import { useDraggedColumn } from './RowDrop';
import { BreakdownRow, ConditionRow, MeasureRow, SortRow } from './StepChoices';

export interface RowsProps {
  openKey: string | null;
  onOpen: OpenPanel;
  missing: Missing[];
}

/** "احسب", "قسّم حسب", "احصر في", "رتّب": two by two on a wide desk, one under another below it. */
export function QuestionRows(props: RowsProps) {
  const moving = useDraggedColumn();
  return (
    <div className="grid gap-px bg-seam @min-[1060px]:grid-cols-[minmax(0,5fr)_minmax(0,4fr)]">
      <MeasureRow {...props} moving={moving} />
      <BreakdownRow {...props} moving={moving} />
      <ConditionRow {...props} moving={moving} />
      <SortRow {...props} moving={moving} />
    </div>
  );
}
