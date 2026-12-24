import { useEffect, useRef, useState, type KeyboardEvent } from 'react';

import type { ColumnRef } from '../../api/builder';
import { Button } from '../../components/Button';
import { Icon } from '../../components/icons';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { textProblem } from './fieldProblems';
import { SearchField } from './Options';
import { VALUE_SUGGESTION_LIMIT } from './previewSql';
import { isComputedRef } from './refs';
import { suggestionKey, type ValueSuggestions } from './useValueSuggestions';
import { ChipsField } from './ValueEditors';

// A list this long is searched; a shorter one is read at a glance.
const SEARCH_FROM = 9;

const ROW = 'flex min-h-field w-full cursor-pointer items-center gap-3 px-3 py-1.5 text-start text-control hover:bg-nav-hover';

interface ChecksProps {
  /** What the column holds, as far as it was read. */
  values: string[];
  chosen: string[];
  onChange: (values: string[]) => void;
  /** Take the focus: the button that asked for the list left with it. */
  focus: boolean;
}

/** The column's values, each ticked or not. One the list does not have is typed over it. */
function ValueChecks({ values, chosen, onChange, focus }: ChecksProps) {
  const [text, setText] = useState('');
  const [typing, setTyping] = useState(false);
  // Chosen before, and not among the values read. They stay in the list once unticked, to be ticked again.
  const [added, setAdded] = useState(() => chosen.filter((value) => !values.includes(value)));
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focus || typing) root.current?.querySelector('input')?.focus();
  }, [focus, typing]);
  const all = [...added, ...values];
  const typed = text.trim();
  const shown = typed === '' ? all : all.filter((value) => value.toLocaleLowerCase().includes(typed.toLocaleLowerCase()));
  const fresh = typed !== '' && !all.includes(typed) && textProblem('value', typed) === null;
  const toggle = (value: string) => onChange(chosen.includes(value) ? chosen.filter((item) => item !== value) : [...chosen, value]);
  const add = () => {
    setAdded([typed, ...added]);
    onChange([...chosen, typed]);
    setText('');
  };
  const onKey = (event: KeyboardEvent) => {
    // Enter on an empty field confirms the editor, as everywhere in it.
    if (event.key !== 'Enter' || typed === '' || event.nativeEvent.isComposing) return;
    event.preventDefault();
    const [only, second] = shown;
    if (all.includes(typed)) toggle(typed);
    else if (only !== undefined && second === undefined) toggle(only);
    else if (fresh) add();
  };
  return (
    <div ref={root} className="flex flex-col">
      {(typing || all.length >= SEARCH_FROM) && (
        <div onKeyDown={onKey} className="flex flex-col pt-1">
          <SearchField value={text} onChange={setText} label={t('desk.value_search')} />
        </div>
      )}
      <ul aria-label={t('builder.values_existing')}>
        {shown.map((value) => (
          <li key={value}>
            <label className={`${ROW} has-checked:font-semibold`}>
              <input type="checkbox" checked={chosen.includes(value)} onChange={() => toggle(value)} className="size-4.5 accent-accent" />
              <bdi className="min-w-0 wrap-anywhere">{value}</bdi>
            </label>
          </li>
        ))}
      </ul>
      {fresh && <button type="button" onClick={add} className={ROW}><Icon name="plus" size={18} className="text-ink-2" />{t('desk.value_use').replace('{value}', typed)}</button>}
      {typed === '' && !typing && all.length < SEARCH_FROM && (
        <button type="button" onClick={() => setTyping(true)} className={`${ROW} text-ink-2 hover:text-ink`}><Icon name="plus" size={18} />{t('desk.value_other')}</button>
      )}
      {typed === '' && values.length >= VALUE_SUGGESTION_LIMIT && <p className="px-3 py-1.5 text-label text-muted">{t('desk.values_cut').replace('{count}', String(VALUE_SUGGESTION_LIMIT))}</p>}
    </div>
  );
}

interface Props {
  projectId: number;
  column: ColumnRef;
  suggestions: ValueSuggestions;
  /** The question's tables are small enough to be read without asking, as its preview is. */
  auto: boolean;
  chosen: string[];
  onChange: (values: string[]) => void;
}

/**
 * The values of a text condition, ticked from what the column holds: read as the editor opens where the preview runs
 * by itself too, and elsewhere when a person asks. One query, 200 values at most. A computed column has no table to
 * read, so its values are typed.
 */
export function ValuePick({ projectId, column, suggestions, auto, chosen, onChange }: Props) {
  const [asked, setAsked] = useState(false);
  const field = isComputedRef(column) ? null : column;
  const key = field === null ? '' : suggestionKey(projectId, field);
  const state = suggestions.status?.key === key ? suggestions.status.state : null;
  const values = field === null ? undefined : suggestions.cached(field);
  const wanted = auto && values === undefined && state === null;
  useEffect(() => {
    if (wanted && field !== null) suggestions.load(field);
  }, [wanted, field, suggestions]);
  if (field !== null && (wanted || state === 'loading')) {
    return <div className="px-3 py-3"><Skeleton lines={4} /></div>;
  }
  if (values !== undefined && values.length > 0) {
    return <ValueChecks values={values} chosen={chosen} onChange={onChange} focus={asked} />;
  }
  return (
    <>
      <ChipsField label={t('builder.values_label')} type="text" values={chosen} onChange={onChange} />
      <p className="px-3 text-label text-muted text-pretty">{t(values === undefined ? 'builder.values_as_stored' : 'builder.values_none')}</p>
      {field !== null && values === undefined && (
        <div className="flex items-center gap-2 px-3 pt-1 pb-1">
          <Button onClick={() => { setAsked(true); suggestions.load(field); }}>{t('builder.values_existing')}</Button>
          {state === 'failed' && <span role="alert" className="text-label text-down">{t('builder.values_failed')}</span>}
        </div>
      )}
    </>
  );
}
