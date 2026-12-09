import { Fragment } from 'react';

import type { DashboardFilter, FilterValues } from '../../api/types';
import { t } from '../../i18n';

interface GoneFiltersNoticeProps {
  /** The dashboard's filters. */
  filters: readonly DashboardFilter[];
  /** What the draft holds, by filter name. */
  values: FilterValues;
}

/**
 * Names the values held for a filter the dashboard no longer has (a lost filter has no label). The report and
 * alert editors leave them out of what they save, so they say which before the admin saves.
 */
export function GoneFiltersNotice({ filters, values }: GoneFiltersNoticeProps) {
  const known = new Set(filters.map((filter) => filter.name));
  const names = Object.keys(values).filter((name) => !known.has(name) && (values[name] ?? []).some((value) => value !== ''));
  if (names.length === 0) {
    return null;
  }
  const [before, after] = t('mail.gone_filters').split('{names}');
  return (
    <p role="status" className="mx-4 mt-4 rounded-md border border-warn/60 bg-warn/10 px-3.5 py-3 text-label text-ink-2 text-pretty">
      {before}
      {names.map((name, index) => (
        <Fragment key={name}>
          {index > 0 && t('alert.s.comma')}«<bdi className="font-medium text-ink">{name}</bdi>»
        </Fragment>
      ))}
      {after}
    </p>
  );
}
