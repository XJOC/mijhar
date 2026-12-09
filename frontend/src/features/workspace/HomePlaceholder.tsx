import { Link } from 'react-router';

import { t } from '../../i18n';

/** `/`: the home page is drawn later; until then it points at the dashboards. */
export function HomePlaceholder() {
  return (
    <div className="flex flex-col gap-3">
      <h1 className="text-headline font-semibold">{t('nav.home')}</h1>
      <p className="text-control text-ink-2">{t('page.home')}</p>
      <div>
        <Link to="/dashboards" className="text-control text-accent-text">
          {t('nav.dashboards')}
        </Link>
      </div>
    </div>
  );
}
