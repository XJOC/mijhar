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
 * "القيم الموجودة": the distinct values of a text column, read only when a person asks (one query, 200 values
 * at most), to pick from instead of typing them. A computed column has no table to read.
 */
export function SuggestedValues({ projectId, column, suggestions, chosen, onChange }: Props) {
  if (isComputedRef(column)) {
    return null;
  }
  const values = suggestions.cached(column);
  const key = suggestionKey(projectId, column);
  const status = suggestions.status?.key === key ? suggestions.status.state : null;
  const toggle = (value: string, on: boolean) => onChange(on ? [...chosen, value] : chosen.filter((item) => item !== value));
  return (
    <div className="flex flex-col gap-1.5 px-3 pb-1">
      <div className="flex items-center gap-2">
        <Button onClick={() => suggestions.load(column)} disabled={status === 'loading'}>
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
        <ul className="flex max-h-40 flex-col overflow-auto rounded-md border border-seam">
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
