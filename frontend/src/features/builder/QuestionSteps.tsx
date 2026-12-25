import type { Missing } from './missing';
import type { OpenPanel } from './panelState';
import { Steps } from './Step';
import { BreakdownStep, ConditionStep, MeasureStep, SortStep } from './StepChoices';
import { TableStep } from './TableStep';

export interface StepProps {
  openKey: string | null;
  onOpen: OpenPanel;
  missing: Missing[];
}

/** "الجدول", "احسب", "قسّم حسب", "احصر في", "رتّب". */
export function QuestionSteps(props: StepProps) {
  return (
    <Steps>
      <TableStep {...props} />
      <MeasureStep {...props} />
      <BreakdownStep {...props} />
      <ConditionStep {...props} />
      <SortStep {...props} />
    </Steps>
  );
}
