import { Fragment } from 'react';

import { t } from '../../../i18n';

/**
 * The saved values the dashboard has no filter for, by their names (a lost filter has no label). The editor
 * leaves them out of what it saves, so it says which before the admin saves.
 */
export function GoneFiltersNotice({ names }: { names: readonly string[] }) {
  const [before, after] = t('report.gone_filters').split('{names}');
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
