import { useEffect, useRef } from 'react';

import type { ColumnRef } from '../../api/builder';
import { Button } from '../../components/Button';
import { t } from '../../i18n';
import { isComputedRef } from './refs';
import { suggestionKey, type ValueSuggestions } from './useValueSuggestions';

interface Props {
  projectId: number;
  column: ColumnRef;
  suggestions: ValueSuggestions;
  chosen: string[];
  onChange: (values: string[]) => void;
}

/**
 * The button is disabled while the values are read, which drops focus to the page; it comes back on the first
 * value, with the list brought into view, or on the button when there is nothing to pick.
 */
function useFocusFirst(status: string | null, count: number | undefined) {
  const root = useRef<HTMLDivElement>(null);
  const asked = useRef(false);
  useEffect(() => {
    if (!asked.current || status === 'loading') return;
    asked.current = false;
    const first = root.current?.querySelector<HTMLElement>('input');
    root.current?.scrollIntoView({ block: 'nearest' });
    (first ?? root.current?.querySelector('button'))?.focus({ preventScroll: true });
  }, [status, count]);
  return [root, () => void (asked.current = true)] as const;
}

/**
 * "القيم الموجودة": the distinct values of a text column, read only when a person asks (one query, 200 values
 * at most), to pick from instead of typing them. A computed column has no table to read.
 */
export function SuggestedValues({ projectId, column, suggestions, chosen, onChange }: Props) {
  const computed = isComputedRef(column);
  const key = computed ? '' : suggestionKey(projectId, column);
  const status = suggestions.status?.key === key ? suggestions.status.state : null;
  const [list, ask] = useFocusFirst(status, computed ? undefined : suggestions.cached(column)?.length);
  if (computed) {
    return null;
  }
  const values = suggestions.cached(column);
  const toggle = (value: string, on: boolean) => onChange(on ? [...chosen, value] : chosen.filter((item) => item !== value));
  return (
    <div ref={list} className="flex flex-col gap-1.5 px-3 pb-1">
      <div className="flex items-center gap-2">
        <Button onClick={() => { ask(); suggestions.load(column); }} disabled={status === 'loading'}>
          {status === 'loading' ? t('builder.values_loading') : t('builder.values_existing')}
        </Button>
        {status === 'failed' && (
          <span role="alert" className="text-label text-down">
            {t('builder.values_failed')}
          </span>
        )}
      </div>
      {values !== undefined && values.length === 0 && <p className="text-label text-muted">{t('builder.values_none')}</p>}
      {values !== undefined && values.length > 0 && (
        <ul className="flex shrink-0 flex-col rounded-md border border-seam">
          {values.map((value) => (
            <li key={value}>
              <label className="flex min-h-control cursor-pointer items-center gap-2 px-2.5 text-label hover:bg-panel-2 max-phone:min-h-11">
                <input type="checkbox" checked={chosen.includes(value)} onChange={(event) => toggle(value, event.target.checked)} className="size-4 accent-accent" />
                <bdi dir="ltr" className="font-mono text-mono-small">
                  {value}
                </bdi>
              </label>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
