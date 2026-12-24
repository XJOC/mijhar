import type { ReactNode } from 'react';

import { t } from '../i18n';
import { RIYAL_BOX, RIYAL_PATHS } from './riyalShape';

/**
 * The symbol at the height of the figure beside it (0.66em in the figures'
 * face), on its baseline and in its colour (SAMA rule 7). Its width keeps the
 * published proportions (rule 5).
 */
export function RiyalSymbol() {
  return (
    <svg
      viewBox={`0 0 ${String(RIYAL_BOX.width)} ${String(RIYAL_BOX.height)}`}
      role="img"
      aria-label={t('money.riyal')}
      className="inline-block h-[0.66em] w-[0.59em] shrink-0 fill-current align-baseline"
    >
      {RIYAL_PATHS.map((path) => (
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
      <span className="me-[0.2em]">
        <RiyalSymbol />
      </span>
      {children}
    </span>
  );
}
