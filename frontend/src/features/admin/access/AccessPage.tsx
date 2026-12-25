import { NavLink, Outlet } from 'react-router';

import { t, type MessageKey } from '../../../i18n';

const VIEWS: readonly { to: string; label: MessageKey }[] = [
  { to: '/settings/people', label: 'admin.users' },
  { to: '/settings/people/roles', label: 'admin.roles' },
  { to: '/settings/people/folders', label: 'access.folders' },
];

const VIEW =
  'inline-flex items-center justify-center border-b-2 border-transparent pt-2 pb-2 text-control text-muted no-underline transition-colors duration-150 ease-standard hover:text-ink aria-[current=page]:border-accent aria-[current=page]:font-medium aria-[current=page]:text-ink max-phone:min-h-11 max-phone:min-w-11';

/** People, roles and permissions in one place: three views of the same thing, each at its own address. */
export function AccessPage() {
  return (
    // One width for the head and every view, so the seam under the tabs ends where the content does.
    <div className="flex max-w-5xl flex-col gap-4">
      <div>
        <h1 className="page-title">{t('settings.group_people')}</h1>
        <p className="mt-0.5 max-w-[78ch] text-control text-muted text-pretty">{t('access.lede')}</p>
        <nav aria-label={t('access.views')} className="mt-2.5 flex flex-wrap gap-x-5 border-b border-seam">
          {VIEWS.map((view) => (
            <NavLink key={view.to} to={view.to} end className={VIEW}>
              {t(view.label)}
            </NavLink>
          ))}
        </nav>
      </div>
      <Outlet />
    </div>
  );
}
