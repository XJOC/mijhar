import type { UseQueryResult } from '@tanstack/react-query';
import { useState } from 'react';

import type { BuilderDef } from '../../api/builder';
import type { DashboardFilter, FilterValues, Schema } from '../../api/types';
import { QueryView } from '../../components/QueryView';
import { t } from '../../i18n';
import { BuilderEnvProvider, type BuilderEnv } from './BuilderContext';
import { hasTable } from './defOps';
import type { LabelIndex } from './labels';
import type { Missing } from './missing';
import { AddButton } from './Pill';
import { PanelRouter, type OpenState } from './Panels';
import { pillKeyOf } from './panelState';
import { StepChoices } from './StepChoices';
import { StepData } from './StepData';
import { StepSection, StepsLoading } from './StepSection';
import { Hint } from './ui';
import { useValueSuggestions } from './useValueSuggestions';

export interface QuestionPanelProps {
  def: BuilderDef;
  onDef: (def: BuilderDef) => void;
  projectId: number;
  filters: readonly DashboardFilter[];
  schema: UseQueryResult<Schema>;
  labels: LabelIndex;
  missing: Missing[];
  admin: boolean;
  values?: FilterValues | undefined;
}

/** Before a table is chosen: one wide button, a sentence on where to start, and the later steps dimmed. */
function EmptyQuestion({ onOpen }: { onOpen: (anchor: HTMLElement) => void }) {
  return (
    <>
      <StepSection title="builder.step.data">
        <AddButton wide icon="table" onOpen={onOpen}>
          {t('builder.pick_table')}
        </AddButton>
        <Hint>{t('builder.start_hint')}</Hint>
      </StepSection>
      <StepSection title="builder.step.conditions" dim />
      <StepSection title="builder.step.summary" dim />
      <StepSection title="builder.step.order" dim />
    </>
  );
}

function Steps({ env, missing, onDef }: { env: BuilderEnv; missing: Missing[]; onDef: (def: BuilderDef) => void }) {
  const [open, setOpen] = useState<OpenState | null>(null);
  const suggestions = useValueSuggestions(env.projectId, env.admin);
  const onOpen = (state: OpenState['state'], anchor: HTMLElement) => {
    // A second press on the pill whose editor is open closes it.
    setOpen((current) => (current !== null && pillKeyOf(current.state) !== null && pillKeyOf(current.state) === pillKeyOf(state) ? null : { state, anchor }));
  };
  const openKey = pillKeyOf(open?.state ?? null);
  return (
    <BuilderEnvProvider value={env}>
      {hasTable(env.def) ? (
        <>
          <StepData openKey={openKey} onOpen={onOpen} missing={missing} />
          <StepChoices openKey={openKey} onOpen={onOpen} missing={missing} />
        </>
      ) : (
        <EmptyQuestion onOpen={(anchor) => onOpen({ kind: 'table' }, anchor)} />
      )}
      {open !== null && <PanelRouter open={open} setOpen={setOpen} onDef={onDef} suggestions={suggestions} />}
    </BuilderEnvProvider>
  );
}

/**
 * "السؤال": the four steps of the question builder in the settings column. The tables come from the schema
 * query, so the steps show skeleton bars while it loads and an error with a retry when it fails.
 */
export default function QuestionPanel({ def, onDef, projectId, filters, schema, labels, missing, admin, values }: QuestionPanelProps) {
  return (
    <QueryView query={schema} loading={<StepsLoading />}>
      {(tables) => <Steps env={{ def, schema: tables, labels, filters, projectId, admin, values, onDef }} missing={missing} onDef={onDef} />}
    </QueryView>
  );
}
