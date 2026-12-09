import { useState } from 'react';

import type { Bucket, BuilderBreakdown } from '../../api/builder';
import { t } from '../../i18n';
import { useBuilderEnv } from './BuilderContext';
import { columnInfo } from './columnInfo';
import { defaultBreakdownName } from './defaultNames';
import { takenResultNames } from './defOps';
import { textProblem } from './fieldProblems';
import { Field, FieldError, FullSegmented, MONO_INPUT } from './Options';
import { Panel, PanelBody, PanelFooter } from './Panel';
import { RefName } from './ui';

const BUCKETS: Bucket[] = ['day', 'week', 'month', 'quarter', 'year'];

interface Props {
  anchor: HTMLElement | null;
  /** null for a new breakdown. */
  index: number | null;
  initial: BuilderBreakdown;
  onSave: (breakdown: BuilderBreakdown) => void;
  onRemove?: () => void;
  onBack?: () => void;
  onClose: () => void;
}

/** A breakdown by a column, or by a date at one of five periods (the week starts on Sunday). */
export function BreakdownPanel({ anchor, index, initial, onSave, onRemove, onBack, onClose }: Props) {
  const env = useBuilderEnv();
  const [draft, setDraft] = useState<BuilderBreakdown>(initial);
  const [named, setNamed] = useState(index !== null);
  const isDate = columnInfo(env.def, env.schema, draft.column)?.kind === 'date';
  const taken = takenResultNames(env.def, index === null ? {} : { breakdown: index });
  const problem = taken.includes(draft.as) ? 'builder.err.duplicate' : textProblem('name', draft.as);
  const setBucket = (bucket: Bucket) => {
    const next = { ...draft, bucket };
    setDraft(named ? next : { ...next, as: defaultBreakdownName(next, taken) });
  };
  const done = () => problem === null && onSave(draft);
  return (
    <Panel
      title={
        <>
          {t('builder.breakdown_by')} <RefName column={draft.column} />
        </>
      }
      anchor={anchor}
      onClose={onClose}
      onDone={done}
      {...(onBack === undefined ? {} : { onBack })}
    >
      <PanelBody>
        {isDate && (
          <>
            <p className="px-3 text-label text-muted">{t('builder.bucket_label')}</p>
            <FullSegmented
              label={t('builder.bucket_label')}
              value={draft.bucket ?? 'month'}
              options={BUCKETS.map((value) => ({ value, label: t(`builder.bucket.${value}`) }))}
              onChange={setBucket}
            />
            <p className="px-3 text-label text-muted">{t('builder.week_starts')}</p>
          </>
        )}
        <Field label={t('builder.result_name')} hint={t('builder.result_name_hint')}>
          {(id) => (
            <input
              id={id}
              value={draft.as}
              onChange={(event) => {
                setNamed(true);
                setDraft({ ...draft, as: event.target.value });
              }}
              spellCheck={false}
              aria-invalid={problem !== null}
              className={MONO_INPUT}
            />
          )}
        </Field>
        {problem !== null && <FieldError>{t(problem)}</FieldError>}
      </PanelBody>
      <PanelFooter {...(onRemove === undefined ? {} : { onRemove })} onDone={done} doneDisabled={problem !== null} />
    </Panel>
  );
}
