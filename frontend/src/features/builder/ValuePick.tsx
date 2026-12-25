import { useEffect, useRef, useState, type KeyboardEvent } from 'react';

import type { ColumnRef, TableColumnRef } from '../../api/builder';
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

/** Each value in a row of its own, ticked or not. */
function Ticks({ values, chosen, onToggle }: { values: string[]; chosen: string[]; onToggle: (value: string) => void }) {
  return (
    <ul aria-label={t('builder.values_existing')}>
      {values.map((value) => (
        <li key={value}>
          <label className={`${ROW} has-checked:font-semibold`}>
            <input type="checkbox" checked={chosen.includes(value)} onChange={() => onToggle(value)} className="size-4.5 accent-accent" />
            <bdi className="min-w-0 wrap-anywhere">{value}</bdi>
          </label>
        </li>
      ))}
    </ul>
  );
}

interface ChecksProps {
  /** What the column holds, as far as it was read. */
  values: string[];
  chosen: string[];
  onChange: (values: string[]) => void;
  onTyped: (value: string) => void;
  /** Take the focus: the button that asked for the list left with it. */
  focus: boolean;
}

/** The column's values, each ticked or not. One the list does not have is typed over it. */
function ValueChecks({ values, chosen, onChange, onTyped, focus }: ChecksProps) {
  const [text, setText] = useState('');
  const [typing, setTyping] = useState(false);
  // Chosen before, and not among the values read. They stay in the list once unticked, to be ticked again.
  const [added, setAdded] = useState(() => chosen.filter((value) => !values.includes(value)));
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focus || typing) root.current?.querySelector('input')?.focus();
  }, [focus, typing]);
  const all = [...added, ...values];
  const holding = (words: string) => all.filter((value) => value.toLocaleLowerCase().includes(words.toLocaleLowerCase()));
  const isNew = (value: string) => value !== '' && !all.includes(value) && textProblem('value', value) === null;
  const typed = text.trim();
  const shown = holding(typed);
  const fresh = isNew(typed);
  // Words that find something are a search. Words that find nothing are a value, which "تم" takes along.
  const write = (words: string) => {
    const value = words.trim();
    setText(words);
    onTyped(isNew(value) && holding(value).length === 0 ? value : '');
  };
  const toggle = (value: string) => onChange(chosen.includes(value) ? chosen.filter((item) => item !== value) : [...chosen, value]);
  const add = () => {
    setAdded([typed, ...added]);
    onChange([...chosen, typed]);
    write('');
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
  const addTyped = () => {
    add();
    root.current?.querySelector('input')?.focus();
  };
  return (
    <div ref={root} className="flex flex-col">
      {(typing || all.length >= SEARCH_FROM) && (
        <div onKeyDown={onKey} className="flex flex-col pt-1">
          <SearchField value={text} onChange={write} label={t('desk.value_search')} />
        </div>
      )}
      <Ticks values={shown} chosen={chosen} onToggle={toggle} />
      {fresh && <button type="button" onClick={addTyped} className={ROW}><Icon name="plus" size={18} className="text-ink-2" />{t('desk.value_use').replace('{value}', typed)}</button>}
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
  /** A value that stands typed and not added yet, or nothing. */
  onTyped: (value: string) => void;
}

/**
 * The values of a text condition, ticked from what the column holds: read as the editor opens where the preview runs
 * by itself too, and elsewhere when a person asks. One query, 200 values at most. A computed column has no table to
 * read, so its values are typed.
 */
export function ValuePick({ projectId, column, suggestions, auto, chosen, onChange, onTyped }: Props) {
  const [asked, setAsked] = useState(false);
  const [pending, setPending] = useState('');
  const field = isComputedRef(column) ? null : column;
  const key = field === null ? '' : suggestionKey(projectId, field);
  const state = suggestions.status?.key === key ? suggestions.status.state : null;
  const values = field === null ? undefined : suggestions.cached(field);
  const wanted = auto && values === undefined && state === null;
  useEffect(() => {
    if (wanted && field !== null) suggestions.load(field);
  }, [wanted, field, suggestions]);
  const note = (value: string) => {
    setPending(value);
    onTyped(value);
  };
  // The field gives its place to the list, so what stands in it joins the chosen values first.
  const read = (from: TableColumnRef) => {
    if (pending !== '' && !chosen.includes(pending) && textProblem('value', pending) === null) onChange([...chosen, pending]);
    note('');
    setAsked(true);
    suggestions.load(from);
  };
  if (field !== null && (wanted || state === 'loading')) {
    return <div className="px-3 py-3"><Skeleton lines={4} /></div>;
  }
  if (values !== undefined && values.length > 0) {
    return <ValueChecks values={values} chosen={chosen} onChange={onChange} onTyped={note} focus={asked} />;
  }
  return (
    <>
      <ChipsField label={t('builder.values_label')} type="text" values={chosen} onChange={onChange} onTyped={note} />
      <p className="px-3 text-label text-muted text-pretty">{t(values === undefined ? 'builder.values_as_stored' : 'builder.values_none')}</p>
      {field !== null && values === undefined && (
        <div className="flex items-center gap-2 px-3 pt-1 pb-1">
          <Button onClick={() => read(field)}>{t('builder.values_existing')}</Button>
          {state === 'failed' && <span role="alert" className="text-label text-down">{t('builder.values_failed')}</span>}
        </div>
      )}
    </>
  );
}
