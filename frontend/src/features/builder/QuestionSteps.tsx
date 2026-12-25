import type { ReactNode } from 'react';

import type { Missing } from './missing';
import type { OpenPanel } from './panelState';
import { StepPair, Steps } from './Step';
import { BreakdownStep, ConditionStep, MeasureStep, SortStep } from './StepChoices';
import { useStepsFace } from './stepsFace';
import { TableStep } from './TableStep';

export interface StepProps {
  openKey: string | null;
  onOpen: OpenPanel;
  missing: Missing[];
}

/** "الجدول", "احسب", "قسّم حسب", "احصر في", "رتّب". */
export function QuestionSteps({ database, ...props }: StepProps & { database?: ReactNode }) {
  return (
    <Steps>
      <TableStep {...props} database={database} />
      <StepPair>
        <MeasureStep {...props} />
        <BreakdownStep {...props} />
      </StepPair>
      <ConditionStep {...props} />
      {/* The order is a matter of the answer, so it waits until there is one. */}
      {!useStepsFace() && <SortStep {...props} />}
    </Steps>
  );
}
