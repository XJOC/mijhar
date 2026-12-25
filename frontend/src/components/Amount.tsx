import { createContext, useContext, type ReactNode } from 'react';

import { t } from '../i18n';
import { currency, currencyName, currencySign, RIYAL, type Currency } from './currency';
import { RIYAL_BOX, RIYAL_PATHS } from './riyalShape';

/** A currency not saved yet, over the organization's own: the preview beside the setting. */
export const DraftCurrency = createContext<Currency | null>(null);

/**
 * The riyal symbol at the height of the figure beside it (0.66em in the figures'
 * face), on its baseline and in its colour (SAMA rule 7). Its width keeps the
 * published proportions (rule 5).
 */
function RiyalSymbol() {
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

/** The organization's currency: the riyal's symbol is drawn, since a font may not have it yet, and every other sign is text under its full name. */
export function CurrencySign() {
  const code = useContext(DraftCurrency) ?? currency();
  return code === RIYAL ? <RiyalSymbol /> : <bdi role="img" aria-label={currencyName(code)}>{currencySign(code)}</bdi>;
}

/**
 * A figure as an amount: the sign on its left with a space between, in any
 * page direction and before a minus sign (SAMA usage rules 1, 2 and 4), and so
 * for every currency. The riyal symbol is never mirrored (rule 8), so the pair
 * always runs left to right.
 */
export function Amount({ children }: { children: ReactNode }) {
  return (
    <span dir="ltr" className="whitespace-nowrap">
      <span className="me-[0.2em]">
        <CurrencySign />
      </span>
      {children}
    </span>
  );
}
