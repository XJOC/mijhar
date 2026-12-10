import type { Identity, IdentityLogo, IdentityLogos } from '../../api/identity';
import { t } from '../../i18n';
import type { ThemeName } from './derive';

export const IDENTITY_KEY = ['identity'] as const;

/** The server's name for a product no one has named. */
export const isDefaultName = (name: string) => name === t('identity.default_name');

/** Mijhar's own name is shown in the language of the interface; a client's name is shown as typed. */
export const displayName = (name: string) => (isDefaultName(name) ? t('app.name') : name);

/** Mijhar's own identity, which alone carries the magnifier mark. */
export const isMijhar = (name: string, primary: string | null, hasLogo: boolean) =>
  isDefaultName(name) && primary === null && !hasLogo;

/** The dark variant on the dark theme when there is one, else the main logo. */
export function logoFor<T>(logos: { light: T | null; dark: T | null }, theme: ThemeName): T | null {
  return theme === 'dark' ? (logos.dark ?? logos.light) : logos.light;
}

/** What a place that shows the brand draws. */
export interface BrandParts {
  name: string;
  logo: Pick<IdentityLogo, 'url' | 'wide'> | null;
  /** The magnifier, for Mijhar's own identity. */
  mark: boolean;
}

export function brandParts(identity: Identity, theme: ThemeName): BrandParts {
  return {
    name: displayName(identity.product_name),
    logo: logoFor<IdentityLogo>(identity.logos, theme),
    mark: isMijhar(identity.product_name, identity.primary_color, identity.logos.light !== null),
  };
}

/**
 * The tab icon, by the server's rule for `index.html`: Mijhar's own file, else
 * a square logo, else the letter the server draws. The address changes with the
 * letter and its colour, because a browser keeps a tab icon long.
 */
export function tabIconHref(identity: Pick<Identity, 'product_name' | 'primary_color'> & { logos: Pick<IdentityLogos, 'light'> }): string {
  const { product_name: name, primary_color: primary, logos } = identity;
  if (isMijhar(name, primary, logos.light !== null)) {
    return '/favicon.svg';
  }
  if (logos.light !== null && !logos.light.wide) {
    return logos.light.url;
  }
  return `/identity-icon.svg?v=${encodeURIComponent(`${name}${primary ?? ''}`)}`;
}
