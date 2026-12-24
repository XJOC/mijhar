import { Link } from 'react-router';

import { useTheme } from '../../components/theme';
import { t } from '../../i18n';
import { IdentityBrand } from '../identity/BrandLockup';
import { displayName } from '../identity/brand';
import { useIdentity } from '../identity/useIdentity';

/** The organization's logo and name (DESIGN.md, Top bar); it leads home. */
export function BrandMark() {
  const identity = useIdentity();
  const theme = useTheme();
  const name = identity.data === undefined ? t('app.name') : displayName(identity.data.product_name);
  return (
    <Link
      to="/"
      aria-label={`${name}${t('list.comma')} ${t('workspace.home')}`}
      data-brand-mark
      className="flex max-w-72 min-w-0 items-center rounded-sm ps-1.5 pe-2.5 text-title font-semibold text-ink no-underline max-phone:min-h-11 max-phone:max-w-40"
    >
      <IdentityBrand size="bar" theme={theme} />
    </Link>
  );
}
