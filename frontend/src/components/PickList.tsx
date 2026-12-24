import { useId, useState, type ReactNode } from 'react';

import { foldName, matchScore, searchWords } from '../features/find/matching';
import { t } from '../i18n';
import { Icon } from './icons';

export interface PickItem {
  id: number;
  label: string;
  /** Where it is, under the name. */
  detail: string;
  icon: ReactNode;
  /** A word at the row's end, such as that it is already there. */
  note?: string | undefined;
}

/** A list past this many rows gets its filter field. */
const FILTER_OVER = 6;

const ROW =
  'relative flex min-h-field cursor-pointer items-center gap-2.5 rounded-sm px-2.5 py-1.5 transition-colors duration-150 ease-standard hover:bg-panel-2 has-[:checked]:bg-accent-wash has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 has-[:focus-visible]:outline-accent max-phone:min-h-12';

function matches(item: PickItem, words: readonly string[]): boolean {
  return words.length === 0 || matchScore(foldName(`${item.label} ${item.detail}`), words) !== null;
}

interface PickListProps {
  /** What is being picked, for a screen reader. */
  label: string;
  items: readonly PickItem[];
  chosen: number | null;
  onChoose: (id: number) => void;
}

/** One thing out of a list: names with their places, found by typing, picked with the pointer or the arrows. */
export function PickList({ label, items, chosen, onChoose }: PickListProps) {
  const [text, setText] = useState('');
  const group = useId();
  const words = searchWords(text);
  const shown = items.filter((item) => matches(item, words));
  return (
    <>
      {items.length > FILTER_OVER && (
        <label className="flex h-control shrink-0 items-center gap-2 rounded-sm border border-seam-strong bg-panel ps-2.5 pe-2 text-muted focus-within:border-accent max-phone:h-10">
          <Icon name="search" />
          <input
            type="search"
            value={text}
            onChange={(event) => setText(event.target.value)}
            // Enter here ends the typing; it must not confirm a row picked earlier, which may now be out of sight.
            onKeyDown={(event) => event.key === 'Enter' && event.preventDefault()}
            aria-label={t('pick.filter')}
            placeholder={t('pick.filter')}
            className="min-w-0 flex-1 bg-transparent text-control text-ink outline-none placeholder:text-muted"
          />
        </label>
      )}
      <div role="radiogroup" aria-label={label} className="flex max-h-72 min-h-0 flex-col gap-px overflow-y-auto">
        {shown.length === 0 && <p className="px-2 py-3 text-control text-muted">{t('pick.no_match')}</p>}
        {shown.map((item) => (
          <label key={item.id} className={ROW}>
            <input type="radio" name={group} value={item.id} checked={chosen === item.id} onChange={() => onChoose(item.id)} className="sr-only" />
            {item.icon}
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-control text-ink">{item.label}</span>
              {item.detail !== '' && <span className="truncate text-label-small text-muted">{item.detail}</span>}
            </span>
            {item.note !== undefined && <span className="shrink-0 text-label-small text-muted">{item.note}</span>}
            {chosen === item.id && <Icon name="check" className="text-accent-text" />}
          </label>
        ))}
      </div>
    </>
  );
}
