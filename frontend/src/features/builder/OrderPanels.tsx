import { useState } from 'react';

import type { BuilderSort } from '../../api/builder';
import { t } from '../../i18n';
import { useBuilderEnv } from './BuilderContext';
import { Field, FieldError, FullSegmented, MONO_INPUT, OptionRow, SELECT_CLASS } from './Options';
import { Panel, PanelBody, PanelFooter } from './Panel';
import { firstWord, sortKey, sortTargets, type SortTarget } from './sortWords';
import { UsedMark } from './ui';
import { LIMITS } from './validateText';

interface SortPickProps {
  anchor: HTMLElement | null;
  onPick: (target: SortTarget) => void;
  onClose: () => void;
}

/** What the results can be put in order by, the numbers first. The one picked orders them at once. */
export function SortPickPanel({ anchor, onPick, onClose }: SortPickProps) {
  const env = useBuilderEnv();
  const used = env.def.sort.map((sort) => sortKey(sort.by));
  return (
    <Panel title={`${t('shelf.sort')}…`} anchor={anchor} onClose={onClose}>
      <PanelBody>
        <div>
          {sortTargets(env).map((target) => (
            <OptionRow key={target.key} onPick={() => onPick(target)}>
              <span className="min-w-0 flex-1 wrap-anywhere">{target.text}</span>
              {used.includes(target.key) && <UsedMark />}
            </OptionRow>
          ))}
        </div>
      </PanelBody>
    </Panel>
  );
}

interface SortPanelProps {
  anchor: HTMLElement | null;
  sort: BuilderSort;
  onChange: (sort: BuilderSort) => void;
  onRemove: () => void;
  onClose: () => void;
}

/** One order: by a result of the summary (or a column), from one of its ends. Each pick orders the answer at once. */
export function SortPanel({ anchor, sort, onChange, onRemove, onClose }: SortPanelProps) {
  const targets = sortTargets(useBuilderEnv());
  const chosen = targets.find((target) => target.key === sortKey(sort.by));
  const changeBy = (key: string) => {
    const next = targets.find((target) => target.key === key);
    if (next !== undefined) onChange({ by: next.by, dir: next.dir });
  };
  return (
    <Panel title={t('builder.sort_title')} anchor={anchor} onClose={onClose}>
      <PanelBody>
        <Field label={t('builder.sort_by')}>
          {(id) => (
            <select id={id} value={chosen?.key ?? ''} onChange={(event) => changeBy(event.target.value)} className={SELECT_CLASS}>
              {/* What it was by is gone, and no other stands in for it until one is picked. */}
              {chosen === undefined && <option value="" disabled />}
              {targets.map((target) => (
                <option key={target.key} value={target.key}>
                  {target.text}
                </option>
              ))}
            </select>
          )}
        </Field>
        {chosen !== undefined && (
          <FullSegmented
            label={t('builder.sort_dir')}
            value={sort.dir}
            options={(['desc', 'asc'] as const).map((dir) => ({ value: dir, label: firstWord(chosen.kind, dir) }))}
            onChange={(dir) => onChange({ ...sort, dir })}
          />
        )}
        {targets.length === 0 && <FieldError>{t('builder.sort_none')}</FieldError>}
      </PanelBody>
      <PanelFooter onRemove={onRemove} onDone={onClose} />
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
