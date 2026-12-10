import type { Theme } from '../../components/theme';
import { t } from '../../i18n';
import { brandParts, type BrandParts } from './brand';
import { useIdentity } from './useIdentity';

/** Mijhar's mark: the magnifier with an accent pupil. */
export function BrandGlyph({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false" className="shrink-0">
      <circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" strokeWidth="2.2" />
      <circle cx="10.5" cy="10.5" r="2.2" fill="var(--color-accent)" />
      <path d="M15.5 15.5 21 21" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

/** `bar` is the 28px mark of a top bar; `login` the larger one of the sign-in card. */
export type BrandSize = 'bar' | 'login';

const LOGO: Record<BrandSize, { glyph: number; square: string; wide: string; gap: string }> = {
  bar: { glyph: 20, square: 'h-7', wide: 'h-7 max-w-45', gap: 'gap-2' },
  login: { glyph: 30, square: 'h-10', wide: 'h-12 max-w-60', gap: 'gap-2.5' },
};

/**
 * The logo and the name as one mark: a square logo sits beside the name, and a
 * wide one carries the name and stands alone. The text takes its size from
 * around it.
 */
export function BrandLockup({ parts, size }: { parts: BrandParts; size: BrandSize }) {
  const { name, logo, mark } = parts;
  const look = LOGO[size];
  if (logo?.wide === true) {
    return <img src={logo.url} alt={name} className={`${look.wide} w-auto min-w-0 object-contain`} />;
  }
  return (
    <span className={`flex min-w-0 items-center ${look.gap}`}>
      {logo !== null && <img src={logo.url} alt="" className={`${look.square} w-auto shrink-0`} />}
      {logo === null && mark && <BrandGlyph size={look.glyph} />}
      {/* Truncating clips: the line is tall enough for the dots under an Arabic letter at any size. */}
      <span className="truncate leading-relaxed">{name}</span>
    </span>
  );
}

/**
 * The organization's brand. While it is on its way an empty box holds its
 * place, so a client never sees Mijhar's mark first; if it cannot be read,
 * Mijhar's own is shown.
 */
export function IdentityBrand({ size, theme }: { size: BrandSize; theme: Theme }) {
  const identity = useIdentity();
  if (identity.isPending) {
    return <span aria-hidden="true" className={`block ${LOGO[size].square} w-24`} />;
  }
  const parts = identity.data === undefined ? { name: t('app.name'), logo: null, mark: true } : brandParts(identity.data, theme);
  return <BrandLockup parts={parts} size={size} />;
}
