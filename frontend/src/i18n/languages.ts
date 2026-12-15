export type TextDirection = 'rtl' | 'ltr';

export interface Language {
  /** BCP 47 code; also the name of the translation file, `<code>.json`. */
  code: string;
  /** The language's name written in itself, as the switcher shows it. */
  name: string;
  dir: TextDirection;
  /** Only Arabic and English are held to every key; any other language falls back to English. */
  complete: boolean;
}

/**
 * The one list of languages. A new language is a `<code>.json` file next to
 * this one and one line here: keep a line to a language, because
 * `scripts/i18n-report.sh` and `check-rules.sh` read it with grep.
 */
export const LANGUAGES: readonly Language[] = [
  { code: 'ar', name: 'العربية', dir: 'rtl', complete: true },
  { code: 'en', name: 'English', dir: 'ltr', complete: true },
  { code: 'fr', name: 'Français', dir: 'ltr', complete: false },
];

/** Used when neither the saved choice nor the browser names a listed language. */
export const DEFAULT_LANGUAGE = 'en';
