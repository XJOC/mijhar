import { Link } from 'react-router';

import { t } from '../../i18n';

/** The magnifier with an accent pupil. */
export function BrandGlyph({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" strokeWidth="2.2" />
      <circle cx="10.5" cy="10.5" r="2.2" fill="var(--color-accent)" />
      <path d="M15.5 15.5 21 21" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

/** The mark and the wordmark; it leads home. */
export function BrandMark() {
  return (
    <Link
      to="/"
      aria-label={`${t('app.name')}${t('list.comma')} ${t('workspace.home')}`}
      className="flex items-center gap-2 rounded-sm ps-1.5 pe-2.5 text-title font-semibold text-ink no-underline"
    >
      <BrandGlyph size={20} />
      {t('app.name')}
    </Link>
  );
}
