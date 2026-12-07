import type { ReactNode } from 'react';

import { t } from '../i18n';

// The Saudi riyal symbol as SAMA publishes it (Saudi_Riyal_Symbol-2.svg, 2025),
// paths unchanged. Drawn, not typed, because no font the app ships has U+20C1.
const VIEW_BOX = '0 0 1124.14 1256.39';
const PATHS = [
  'M699.62,1113.02h0c-20.06,44.48-33.32,92.75-38.4,143.37l424.51-90.24c20.06-44.47,33.31-92.75,38.4-143.37l-424.51,90.24Z',
  'M1085.73,895.8c20.06-44.47,33.32-92.75,38.4-143.37l-330.68,70.33v-135.2l292.27-62.11c20.06-44.47,33.32-92.75,38.4-143.37l-330.68,70.27V66.13c-50.67,28.45-95.67,66.32-132.25,110.99v403.35l-132.25,28.11V0c-50.67,28.44-95.67,66.32-132.25,110.99v525.69l-295.91,62.88c-20.06,44.47-33.33,92.75-38.42,143.37l334.33-71.05v170.26l-358.3,76.14c-20.06,44.47-33.32,92.75-38.4,143.37l375.04-79.7c30.53-6.35,56.77-24.4,73.83-49.24l68.78-101.97v-.02c7.14-10.55,11.3-23.27,11.3-36.97v-149.98l132.25-28.11v270.4l424.53-90.28Z',
] as const;

/**
 * The symbol at the cap height of the figure beside it (0.73em in JetBrains
 * Mono, the figures' face), on its baseline and in its colour (SAMA rule 7).
 * Its width keeps the published proportions (rule 5).
 */
export function RiyalSymbol() {
  return (
    <svg
      viewBox={VIEW_BOX}
      role="img"
      aria-label={t('money.riyal')}
      className="inline-block h-[0.73em] w-[0.653em] shrink-0 fill-current align-baseline"
    >
      {PATHS.map((path) => (
        <path key={path} d={path} />
      ))}
    </svg>
  );
}

/**
 * A figure as an amount: the symbol on its left with a space between, in any
 * page direction and before a minus sign (SAMA usage rules 1, 2 and 4). The
 * symbol is never mirrored (rule 8), so the pair always runs left to right.
 */
export function Amount({ children }: { children: ReactNode }) {
  return (
    <span dir="ltr" className="whitespace-nowrap">
      <span className="me-[0.25em]">
        <RiyalSymbol />
      </span>
      {children}
    </span>
  );
}
