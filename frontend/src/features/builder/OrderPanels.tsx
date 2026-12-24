import { useState } from 'react';

import type { BuilderSort } from '../../api/builder';
import { t } from '../../i18n';
import { useBuilderEnv } from './BuilderContext';
import { Field, FieldError, FullSegmented, MONO_INPUT, SELECT_CLASS } from './Options';
import { Panel, PanelBody, PanelFooter } from './Panel';
import { firstWord, sortKey, sortTargets } from './sortWords';
import { LIMITS } from './validateText';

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
              className={SELECT_CLASS}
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
          options={(['desc', 'asc'] as const).map((dir) => ({ value: dir, label: firstWord(chosen?.kind ?? 'other', dir) }))}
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
              placeholder={t('desk.all_results')}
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
