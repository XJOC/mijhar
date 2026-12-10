import { t } from '../../i18n';
import { useSubjectText } from '../questions/words';
import { useBuilderEnv } from './BuilderContext';
import type { Missing } from './missing';
import { sourceKey } from './missing';
import { MissingNotes } from './MissingNotes';
import type { OpenPanel } from './panelState';
import { AddButton, Pill } from './Pill';
import { ConditionWords, BreakdownWords, MeasureWords, SortWords } from './PillWords';
import { Pills, StepSection, SubLabel } from './StepSection';
import { Hint } from './ui';

interface StepProps {
  openKey: string | null;
  onOpen: OpenPanel;
  missing: Missing[];
}

/** "الشروط": one pill per condition. They hold together, so a hint says so from the second one on. */
export function StepConditions({ openKey, onOpen, missing }: StepProps) {
  const { def } = useBuilderEnv();
  const gone = new Set(missing.map((item) => sourceKey(item.source)));
  return (
    <StepSection title="builder.step.conditions">
      <Pills>
        {def.conditions.map((condition, index) => {
          const key = `condition:${String(index)}`;
          return (
            <Pill
              key={key}
              linkKey={key}
              open={openKey === key}
              bad={gone.has(key)}
              onOpen={(anchor) => onOpen({ kind: 'cond', index, draft: condition, join: null }, anchor)}
            >
              <ConditionWords condition={condition} gone={gone.has(key)} />
            </Pill>
          );
        })}
        <AddButton onOpen={(anchor) => onOpen({ kind: 'cond-pick' }, anchor)}>
          {def.conditions.length > 0 ? t('builder.condition_another') : t('builder.condition_add')}
        </AddButton>
      </Pills>
      <MissingNotes missing={missing} kinds={['condition']} />
      {def.conditions.length > 1 && <Hint>{t('builder.conditions_all')}</Hint>}
    </StepSection>
  );
}

/** "التلخيص": what to calculate and what to break it down by. With neither, the card shows rows as they are. */
export function StepSummary({ openKey, onOpen, missing }: StepProps) {
  const { def } = useBuilderEnv();
  const words = useSubjectText();
  const gone = new Set(missing.map((item) => sourceKey(item.source)));
  return (
    <StepSection title="builder.step.summary">
      <SubLabel>{t('builder.measure_calc')}</SubLabel>
      <Pills>
        {def.measures.map((measure, index) => {
          const key = `measure:${String(index)}`;
          return (
            <Pill key={key} linkKey={key} open={openKey === key} bad={gone.has(key)} onOpen={(anchor) => onOpen({ kind: 'measure', index, draft: measure, join: null }, anchor)}>
              <MeasureWords measure={measure} gone={gone.has(key)} />
            </Pill>
          );
        })}
        <AddButton onOpen={(anchor) => onOpen({ kind: 'measure-fn' }, anchor)}>
          {def.measures.length > 0 ? t('builder.measure_another') : t('builder.measure_add')}
        </AddButton>
      </Pills>
      <SubLabel>{t('builder.breakdown_label')}</SubLabel>
      <Pills>
        {def.breakdowns.map((breakdown, index) => {
          const key = `breakdown:${String(index)}`;
          return (
            <Pill key={key} linkKey={key} open={openKey === key} bad={gone.has(key)} onOpen={(anchor) => onOpen({ kind: 'break', index, draft: breakdown, join: null }, anchor)}>
              <BreakdownWords breakdown={breakdown} gone={gone.has(key)} />
            </Pill>
          );
        })}
        <AddButton onOpen={(anchor) => onOpen({ kind: 'break-pick' }, anchor)}>
          {def.breakdowns.length > 0 ? t('builder.breakdown_another') : t('builder.breakdown_add')}
        </AddButton>
      </Pills>
      <MissingNotes missing={missing} kinds={['measure', 'breakdown']} />
      {def.measures.length + def.breakdowns.length === 0 && <Hint>{words('builder.no_summary')}</Hint>}
    </StepSection>
  );
}

/** "الترتيب والحد": sort pills and the limit. With no limit a hint says the project's own limit still applies. */
export function StepOrder({ openKey, onOpen, missing }: StepProps) {
  const { def } = useBuilderEnv();
  const gone = new Set(missing.map((item) => sourceKey(item.source)));
  const canSort = def.measures.length + def.breakdowns.length > 0 || def.table !== '';
  return (
    <StepSection title="builder.step.order">
      <Pills>
        {def.sort.map((sort, index) => {
          const key = `sort:${String(index)}`;
          return (
            <Pill key={key} linkKey={key} open={openKey === key} bad={gone.has(key)} onOpen={(anchor) => onOpen({ kind: 'sort', index, draft: sort }, anchor)}>
              <SortWords sort={sort} gone={gone.has(key)} />
            </Pill>
          );
        })}
        {canSort && (
          <AddButton
            onOpen={(anchor) => onOpen({ kind: 'sort', index: null, draft: { by: { result: '' }, dir: 'asc' } }, anchor)}
          >
            {t('builder.sort_add')}
          </AddButton>
        )}
        <Pill linkKey="limit" open={openKey === 'limit'} onOpen={(anchor) => onOpen({ kind: 'limit' }, anchor)}>
          <span className="text-muted">{t('builder.limit_pill')}</span>{' '}
          {def.limit === null ? t('builder.limit_none') : <span dir="ltr" className="font-mono text-mono-small">{def.limit.toLocaleString('en-US')}</span>}
          {def.limit !== null && <span className="text-muted">{t('builder.limit_rows')}</span>}
        </Pill>
      </Pills>
      <MissingNotes missing={missing} kinds={['sort']} />
      {def.limit === null && <Hint>{t('builder.limit_hint_none')}</Hint>}
    </StepSection>
  );
}

/** The three steps after the data: conditions, summary, and sort with limit. */
export function StepChoices(props: StepProps) {
  return (
    <>
      <StepConditions {...props} />
      <StepSummary {...props} />
      <StepOrder {...props} />
    </>
  );
}
