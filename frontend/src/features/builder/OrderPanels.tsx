import { useState } from 'react';

import type { BuilderSort, ColumnRef, ResultRef } from '../../api/builder';
import { t } from '../../i18n';
import { useBuilderEnv } from './BuilderContext';
import { pickGroups } from './columnPicker';
import { hasSummary } from './defOps';
import { Field, FieldError, FullSegmented, MONO_INPUT, SELECT_CLASS } from './Options';
import { Panel, PanelBody, PanelFooter } from './Panel';
import { isResultRef } from './refs';
import { LIMITS } from './validateText';

/** What a sort can be by, as the select lists it: the results of the summary, or the columns when there is none. */
export function sortTargets(env: ReturnType<typeof useBuilderEnv>): { key: string; text: string; by: ResultRef | ColumnRef }[] {
  const { def } = env;
  if (hasSummary(def)) {
    return [...def.breakdowns.map((b) => b.as), ...def.measures.map((m) => m.as)].map((name) => ({ key: `r:${name}`, text: name, by: { result: name } }));
  }
  return pickGroups(def, env.schema, 'sort')
    .filter((group) => group.role !== 'related')
    .flatMap((group) => group.columns)
    .map((column) => ({
      key: `c:${'table' in column.ref ? column.ref.table : ''}.${column.name}`,
      text: 'table' in column.ref ? `${column.ref.table}.${column.name}` : column.name,
      by: column.ref,
    }));
}

export function sortKey(by: BuilderSort['by']): string {
  if (isResultRef(by)) {
    return `r:${by.result}`;
  }
  return 'computed' in by ? `c:.${by.computed}` : `c:${by.table}.${by.name}`;
}

interface SortPanelProps {
  anchor: HTMLElement | null;
  /** null for a new sort. */
  index: number | null;
  initial: BuilderSort;
  onSave: (sort: BuilderSort) => void;
  onRemove?: () => void;
  onClose: () => void;
}

/** One sort: by a result of the summary (or a column), in one direction. "Top 10" is a descending sort and a limit. */
export function SortPanel({ anchor, index, initial, onSave, onRemove, onClose }: SortPanelProps) {
  const env = useBuilderEnv();
  const targets = sortTargets(env);
  // A new sort starts on the first thing it can be by.
  const [draft, setDraft] = useState<BuilderSort>(() =>
    targets.some((target) => target.key === sortKey(initial.by)) ? initial : { ...initial, by: targets[0]?.by ?? initial.by },
  );
  const chosen = targets.find((target) => target.key === sortKey(draft.by));
  const done = () => chosen !== undefined && onSave(draft);
  return (
    <Panel title={t('builder.sort_title')} anchor={anchor} onClose={onClose} onDone={done}>
      <PanelBody>
        <Field label={t('builder.sort_by')}>
          {(id) => (
            <select
              id={id}
              value={chosen?.key ?? ''}
              onChange={(event) => {
                const next = targets.find((target) => target.key === event.target.value);
                if (next !== undefined) {
                  setDraft({ ...draft, by: next.by });
                }
              }}
              dir="ltr"
              className={`${SELECT_CLASS} font-mono text-code`}
            >
              {targets.map((target) => (
                <option key={target.key} value={target.key}>
                  {target.text}
                </option>
              ))}
            </select>
          )}
        </Field>
        <FullSegmented
          label={t('builder.sort_dir')}
          value={draft.dir}
          options={[
            { value: 'asc', label: t('builder.sort_asc') },
            { value: 'desc', label: t('builder.sort_desc') },
          ]}
          onChange={(dir) => setDraft({ ...draft, dir })}
        />
        <p className="px-3 text-label text-muted text-pretty">{t('builder.sort_hint')}</p>
        {index !== null && targets.length === 0 && <FieldError>{t('builder.sort_none')}</FieldError>}
      </PanelBody>
      <PanelFooter {...(onRemove === undefined ? {} : { onRemove })} onDone={done} doneDisabled={chosen === undefined} />
    </Panel>
  );
}

interface LimitPanelProps {
  anchor: HTMLElement | null;
  limit: number | null;
  onSave: (limit: number | null) => void;
  onClose: () => void;
}

function parseLimit(text: string): number | 'bad' | null {
  if (text.trim() === '') {
    return null;
  }
  const value = Number(text);
  return Number.isInteger(value) && value >= 1 && value <= LIMITS.maxLimit ? value : 'bad';
}

/** The limit on rows, 1 to 1,000,000, or none. The project's own limit applies whatever this is. */
export function LimitPanel({ anchor, limit, onSave, onClose }: LimitPanelProps) {
  const [text, setText] = useState(limit === null ? '' : String(limit));
  const parsed = parseLimit(text);
  const done = () => parsed !== 'bad' && onSave(parsed);
  return (
    <Panel title={t('builder.limit_title')} anchor={anchor} onClose={onClose} onDone={done}>
      <PanelBody>
        <Field label={t('builder.limit_label')} hint={t('builder.limit_hint')}>
          {(id) => (
            <input
              id={id}
              value={text}
              onChange={(event) => setText(event.target.value)}
              inputMode="numeric"
              dir="ltr"
              placeholder={t('builder.limit_none')}
              aria-invalid={parsed === 'bad'}
              className={MONO_INPUT}
            />
          )}
        </Field>
        {parsed === 'bad' && <FieldError>{t('builder.limit_bad')}</FieldError>}
      </PanelBody>
      <PanelFooter {...(limit === null ? {} : { onRemove: () => onSave(null) })} onDone={done} doneDisabled={parsed === 'bad'} />
    </Panel>
  );
}
