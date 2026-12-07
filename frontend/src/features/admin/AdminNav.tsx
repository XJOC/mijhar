import { NavLink } from 'react-router';

import { t, type MessageKey } from '../../i18n';
import { navLinkClass } from '../workspace/ProjectTree';

const LINKS: { to: string; label: MessageKey }[] = [
  { to: '/admin/users', label: 'admin.users' },
  { to: '/admin/projects', label: 'admin.projects' },
  { to: '/admin/permissions', label: 'admin.permissions' },
  { to: '/admin/dashboards', label: 'admin.dashboards' },
];

/** Shown to admins only; the routes behind it are guarded on their own. */
export function AdminNav() {
  return (
    <nav aria-label={t('admin.nav')} className="border-t border-seam px-2 py-3">
      <h2 className="mb-1 px-2 font-semibold">{t('admin.nav')}</h2>
      <ul className="flex flex-col gap-1 text-control">
        {LINKS.map((link) => (
          <li key={link.to}>
            <NavLink to={link.to} className={navLinkClass}>
              {t(link.label)}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
