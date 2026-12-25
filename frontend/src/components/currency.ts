import { language, t } from '../i18n';

/** An ISO 4217 code. */
export type Currency = string;

/** What amounts are in until the organization chooses another currency. */
export const RIYAL: Currency = 'SAR';

/** The choices, in the order they are listed: the Gulf and its neighbours, then the currencies most trade is in. */
export const CURRENCIES: readonly Currency[] = 'SAR AED KWD QAR BHD OMR EGP JOD IQD MAD USD EUR GBP TRY INR PKR CNY JPY RUB BRL'.split(' ');

/**
 * What every amount is in: the organization's setting (`Identity.currency`). It stands on the page's root, where the
 * server writes it before any script runs, so no amount is drawn in another currency first.
 */
export function currency(): Currency {
  return globalThis.document?.documentElement.dataset.currency ?? RIYAL;
}

export function setCurrency(code: Currency): void {
  document.documentElement.dataset.currency = code;
}

function platformSign(locale: string, code: Currency, display: 'symbol' | 'narrowSymbol'): string {
  const parts = new Intl.NumberFormat(locale, { style: 'currency', currency: code, currencyDisplay: display }).formatToParts(0);
  // Arabic signs come wrapped in direction marks and end in a stop; the page isolates them itself.
  return (parts.find(({ type }) => type === 'currency')?.value ?? code).replace(/\p{Cf}/gu, '').replace(/(\p{Script=Arabic})\.$/u, '$1');
}

// Written short by many currencies: a bare one stands for the dollar, the pound or the yen alone.
const SHARED = ['$', '£', '¥'];

function findSign(code: Currency): string {
  const known = platformSign('en', code, 'symbol');
  if (known !== code) {
    return known;
  }
  const short = platformSign('en', code, 'narrowSymbol');
  return short === code || SHARED.includes(short) ? platformSign(language.code, code, 'symbol') : short;
}

const signs = new Map<Currency, string>();

/** The sign written beside an amount, such as "$", "د.إ" or "R$". The riyal's is drawn (`CurrencySign`). */
export function currencySign(code: Currency): string {
  const sign = signs.get(code) ?? findSign(code);
  signs.set(code, sign);
  return sign;
}

const names = new Intl.DisplayNames(language.code, { type: 'currency' });

export function currencyName(code: Currency = currency()): string {
  return code === RIYAL ? t('money.riyal') : (names.of(code) ?? code);
}

/** After a figure in a sentence that a screen reader reads: "1,250 ريال". */
export function spokenUnit(): string {
  const code = currency();
  return code === RIYAL ? t('reader.riyal') : currencyName(code);
}

/** Beside a drawing whose figures carry no sign of their own: "بالريال", or the currency's name. */
export function writtenUnit(): string {
  const code = currency();
  return code === RIYAL ? t('chart.in_riyals') : currencyName(code);
}

/** The choices under their names in the page's language. */
export function namedCurrencies(): { code: Currency; name: string }[] {
  return CURRENCIES.map((code) => ({ code, name: currencyName(code) }));
}

/** The space between a sign and its figure, in em of the figure. */
export const SIGN_GAP = 0.2;
const RIYAL_EM = 0.59;
// The widest letter of the faces a sign is written in, so a figure's room is never short.
const LETTER_EM = 0.72;

/** The width of a sign and the space after it, in em of the figure beside it. */
export function signEm(): number {
  const code = currency();
  return SIGN_GAP + (code === RIYAL ? RIYAL_EM : LETTER_EM * currencySign(code).length);
}

/** The same in characters, where a figure's room is counted in them. */
export function signLetters(): number {
  const code = currency();
  return code === RIYAL ? 2 : currencySign(code).length + 1;
}
