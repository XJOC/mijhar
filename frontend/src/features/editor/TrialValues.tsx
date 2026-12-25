import type { KeyboardEvent } from 'react';

import type { DashboardFilter } from '../../api/types';
import { t } from '../../i18n';
import { FilterField } from '../dashboards/FilterField';
import { useSubjectText } from '../questions/words';
import type { CardDraft } from './useCardDraft';

type Asked = Pick<CardDraft, 'form' | 'filters' | 'access'>;

/**
 * The filters whose value changes what the preview shows: those the question or its rows query names. Whoever is
 * not sent the query is offered every one, since which it names is not theirs to know.
 */
export function trialFilters({ form, filters, access }: Asked): readonly DashboardFilter[] {
  if (access === 'looks') return filters;
  const { period } = form.visual_config;
  const written = [...`${form.sql_query}\n${form.rows_sql}`.matchAll(/\{\{([^{}\n]*)\}\}/g)].map((match) => match[1]?.trim());
  const named = new Set([...written, period?.from, period?.to]);
  return filters.filter((filter) => named.has(filter.name));
}

/**
 * Over the answer, where the question's page and the dashboard have them: the question's filters, holding values to
 * try. Enter runs the preview instead of saving.
 */
export function TrialValues({ draft }: { draft: CardDraft }) {
  const { values, setValues, run } = draft;
  const words = useSubjectText();
  const filters = trialFilters(draft);
  if (filters.length === 0) return null;
  function runOnEnter(event: KeyboardEvent) {
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
      event.preventDefault();
      run();
    }
  }
  return (
    <section
      aria-label={t('editor.filter_values')}
      onKeyDown={runOnEnter}
      className="flex flex-wrap items-center gap-x-2 gap-y-1.5 px-6 pb-2 max-phone:px-3.5 max-phone:[&>label]:basis-auto max-phone:[&>label]:h-auto
        max-phone:[&>label]:min-h-11 max-phone:[&>label>span]:whitespace-normal max-phone:[&>label>span]:wrap-anywhere"
    >
      {filters.map((filter) => (
        <FilterField
          key={filter.name}
          filter={filter}
          value={values[filter.name] ?? []}
          onChange={(value) => setValues({ ...values, [filter.name]: value })}
        />
      ))}
      <p className="text-label text-muted">{words('editor.filter_values_hint')}</p>
    </section>
  );
}
