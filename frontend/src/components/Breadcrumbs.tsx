import { Fragment } from 'react';
import { Link } from 'react-router';

import { t } from '../i18n';
import { Icon } from './icons';
import { ShowColumnButton } from './ShowColumnButton';

export interface Crumb {
  label: string;
  /** Left out for a place with no page of its own, such as a folder. */
  to?: string;
}

/**
 * Where the page sits: project, then folder or section. When the person hid
 * the column of a work page, the button that brings it back starts the trail.
 */
export function Breadcrumbs({ items }: { items: Crumb[] }) {
  return (
    <nav aria-label={t('workspace.breadcrumbs')} className="flex flex-wrap items-center gap-1.5 text-label text-muted">
      <ShowColumnButton />
      {items.map((item, index) => (
        <Fragment key={`${String(index)}-${item.label}`}>
          {index > 0 && <Icon name="chevronForward" size={14} className="rtl:-scale-x-100" />}
          {item.to === undefined ? (
            <span>{item.label}</span>
          ) : (
            <Link
              to={item.to}
              className="text-muted no-underline hover:text-ink max-phone:flex max-phone:min-h-11 max-phone:min-w-11 max-phone:max-w-full max-phone:items-center max-phone:wrap-anywhere max-phone:text-ink max-phone:underline"
            >
              {item.label}
            </Link>
          )}
        </Fragment>
      ))}
    </nav>
  );
}
