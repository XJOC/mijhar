import type { CSSProperties } from 'react';

import type { IdentityTokens } from '../../../api/identity';
import type { Themed, ThemeName } from '../../identity/derive';
import { THEMES } from '../../identity/themeTokens';

/**
 * One theme's tokens as inline custom properties, with a client's accent over
 * them. A box styled with these renders as that theme whatever the page is in.
 */
export function themeStyle(theme: ThemeName, tokens: Themed<IdentityTokens> | null = null): CSSProperties {
  const own = tokens?.[theme];
  const accent = own === undefined ? {} : { '--color-accent': own.accent, '--color-accent-text': own.accent_text, '--color-on-accent': own.on_accent };
  return { ...THEMES[theme], ...accent, colorScheme: theme } as CSSProperties;
}
