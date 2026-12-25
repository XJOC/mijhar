import { useId } from 'react';

import { currencySign, namedCurrencies, RIYAL, type Currency } from '../../../components/currency';
import { t } from '../../../i18n';
import { Hint } from './ui';

const OPTIONS = namedCurrencies().map(({ code, name }) => ({ code, text: code === RIYAL ? name : `${name} (${currencySign(code)})` }));

/** What every amount is in, on screen, in a file and in a message. Typing the start of a name finds it. */
export function CurrencyStep({ currency, onCurrency }: { currency: Currency; onCurrency: (currency: Currency) => void }) {
  const hint = useId();
  return (
    <>
      <select
        value={currency}
        aria-label={t('identity.step_currency')}
        aria-describedby={hint}
        onChange={(event) => onCurrency(event.target.value)}
        className="h-field w-full rounded-md border border-seam-strong bg-panel px-2.5 text-control transition-colors duration-150 ease-standard hover:border-muted max-phone:h-11"
      >
        {OPTIONS.map(({ code, text }) => (
          <option key={code} value={code}>
            {text}
          </option>
        ))}
      </select>
      <div id={hint}>
        <Hint>{t('identity.currency_hint')}</Hint>
      </div>
    </>
  );
}
