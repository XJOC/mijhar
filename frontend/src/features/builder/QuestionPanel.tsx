import type { UseQueryResult } from '@tanstack/react-query';
import { useState } from 'react';

import type { BuilderDef } from '../../api/builder';
import type { DashboardFilter, FilterValues, Schema } from '../../api/types';
import { QueryView } from '../../components/QueryView';
import { BuilderEnvProvider, useBuilderEnv, type BuilderEnv } from './BuilderContext';
import { hasTable } from './defOps';
import type { LabelIndex } from './labels';
import type { Missing } from './missing';
import { TableStart } from './TablePanel';
import { PanelRouter, type OpenState } from './Panels';
import { pillKeyOf } from './panelState';
import { depth, nextStage } from './stages';
import { Button } from '../../components/Button';
import { t } from '../../i18n';
import { StepChoices } from './StepChoices';
import { StepData } from './StepData';
import { StepsLoading } from './StepSection';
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
          {(!missing.length || env.def.source) && <StageActions key={env.def.table} blocked={!!missing.length} />}
        </>
      ) : (
        <TableStart />
      )}
      {open !== null && <PanelRouter open={open} setOpen={setOpen} onDef={onDef} suggestions={suggestions} />}
    </BuilderEnvProvider>
  );
}

/**
 * "السؤال": the question steps over the result. The tables come from the schema
 * query, so the steps show skeleton bars while it loads and an error with a retry when it fails.
 */
export default function QuestionPanel({ def, onDef, projectId, filters, schema, labels, missing, admin, values }: QuestionPanelProps) {
  return (
    <QueryView query={schema} loading={<StepsLoading />}>
      {(tables) => <Steps env={{ def, schema: tables, labels, filters, projectId, admin, values, onDef }} missing={missing} onDef={onDef} />}
    </QueryView>
  );
}

function StageActions({ blocked }: { blocked: boolean }) {
  const { def, schema, onDef } = useBuilderEnv();
  const [error, setError] = useState(false);
  const previous = def.source;
  const current = depth(def);
  const advance = () => {
    const next = nextStage(def, schema);
    setError(!next);
    if (next) onDef?.(next);
  };
  return <div className="flex flex-wrap items-center gap-2 border-b border-seam bg-panel px-6 py-2 text-label max-phone:px-3">
    {previous && <>
      <span className="font-medium">{t('builder.stage').replace('{n}', String(current))}</span>
      <Button title={t('builder.previous_hint')} onClick={() => onDef?.(previous)}>{t('builder.previous_stage')}</Button>
    </>}
    {!blocked && current < 5 && <Button onClick={advance}>{t('builder.next_stage')}</Button>}
    {(error || current >= 5) && <span role="status">{t(current >= 5 ? 'builder.stage_limit' : 'builder.stage_invalid')}</span>}
  </div>;
}
