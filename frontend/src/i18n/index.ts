import type ar from './ar.json';
import { DEFAULT_LANGUAGE, LANGUAGES, type Language } from './languages';

/** Keys come from the Arabic file, so a missing or misspelled key is a compile error. */
export type MessageKey = keyof typeof ar;

type Messages = Record<MessageKey, string>;

const STORAGE_KEY = 'mijhar.language';
const FALLBACK_CODE = 'en';

// Unreachable while the list is not empty; keeps the type total without a throw.
const FALLBACK_LANGUAGE: Language = { code: DEFAULT_LANGUAGE, name: DEFAULT_LANGUAGE, dir: 'ltr', complete: true };

/**
 * The saved choice, else the first browser language that is listed (by its
 * base code, so "en-GB" finds "en"), else the default.
 */
export function chooseLanguage(saved: string | null, browser: readonly string[]): Language {
  const listed = (code: string | null) => LANGUAGES.find((language) => language.code === code);
  const fromBrowser = browser
    .map((tag) => listed(tag.toLowerCase().split('-')[0] ?? ''))
    .find((language) => language !== undefined);
  return listed(saved) ?? fromBrowser ?? listed(DEFAULT_LANGUAGE) ?? LANGUAGES[0] ?? FALLBACK_LANGUAGE;
}

/** A partial language on top of the English file: what it lacks shows in English. */
export function withFallback(fallback: Readonly<Record<string, string>>, own: Readonly<Record<string, string>>): Record<string, string> {
  return { ...fallback, ...own };
}

// One chunk per file: only the chosen language's chunk is ever requested.
const files = import.meta.glob<Record<string, string>>('./*.json', { import: 'default' });

async function readFile(code: string): Promise<Record<string, string>> {
  const load = files[`./${code}.json`];
  return load === undefined ? {} : load();
}

async function loadMessages(language: Language): Promise<Messages> {
  const own = await readFile(language.code);
  const merged = language.complete ? own : withFallback(await readFile(FALLBACK_CODE), own);
  return merged as Messages;
}

function storedLanguage(): string | null {
  try {
    return globalThis.localStorage?.getItem(STORAGE_KEY) ?? null;
  } catch {
    // Storage can be blocked by the browser; the browser's language still applies.
    return null;
  }
}

/** The language of this page load. Switching reloads the page, so it never changes. */
export const language: Language = chooseLanguage(storedLanguage(), globalThis.navigator?.languages ?? []);

if (typeof document !== 'undefined') {
  document.documentElement.lang = language.code;
  document.documentElement.dir = language.dir;
}

// Top-level await: every module that imports `t` waits here, so no screen
// draws, and no module-level `t()` runs, before the file is in.
const messages: Messages = await loadMessages(language);

/** Saves the choice and reloads, which is simpler than redrawing every screen and rare. */
export function switchLanguage(code: string): void {
  globalThis.localStorage?.setItem(STORAGE_KEY, code);
  globalThis.location.reload();
}

export function t(key: MessageKey): string {
  return messages[key];
}

/** For keys built at runtime, such as `errors.<code>` from a server response. */
export function isMessageKey(key: string): key is MessageKey {
  return Object.hasOwn(messages, key);
}

type PluralCategory = Intl.LDMLPluralRule;

/** A key prefix whose `.zero` to `.other` forms are all in the Arabic file. */
export type PluralBase = {
  [K in MessageKey]: K extends `${infer Base}.other` ? (`${Base}.${PluralCategory}` extends MessageKey ? Base : never) : never;
}[MessageKey];

const pluralRules = new Intl.PluralRules(language.code);

/**
 * The form of `base` that the language's grammar takes for `count`, such as
 * "3 صفوف" but "11 صفاً". `shown` is the count as the screen writes it; it
 * replaces `{count}` in the forms that hold the number. A language that has
 * fewer forms than the browser selects reads `.other`.
 */
export function plural(base: PluralBase, count: number, shown: string): string {
  const form = `${base}.${pluralRules.select(count)}`;
  const text = isMessageKey(form) ? messages[form] : t(`${base}.other`);
  return text.replace('{count}', shown);
}

/** Words that stand alone start with a capital, which has no place in the middle of a sentence. */
export function inside(words: string): string {
  return words.charAt(0).toLocaleLowerCase(language.code) + words.slice(1);
}

// Latin digits in every language, as the plan writes counts. Arabic keeps
// 'en-US' because its own locales wrap signs in direction marks.
const latin = language.code === 'ar' || language.code === 'en';

/** For number formatting and chart axes. */
export const NUMBER_LOCALE = latin ? 'en-US' : `${language.code}-u-nu-latn`;

/** Gregorian months and Latin digits: 'ar-SA' alone gives the Hijri calendar and Arabic-Indic digits. */
export const DATE_LOCALE = `${language.code}-u-ca-gregory-nu-latn`;

/** A 24-hour clock with Latin digits. */
export const CLOCK_LOCALE = latin ? 'en-GB' : `${language.code}-u-nu-latn-hc-h23`;
