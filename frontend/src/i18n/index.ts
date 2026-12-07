import ar from './ar.json';

/** Keys come from the translation file, so a missing or misspelled key is a compile error. */
export type MessageKey = keyof typeof ar;

const messages: Record<MessageKey, string> = ar;

export function t(key: MessageKey): string {
  return messages[key];
}

/** For keys built at runtime, such as `errors.<code>` from a server response. */
export function isMessageKey(key: string): key is MessageKey {
  return Object.hasOwn(messages, key);
}

type PluralCategory = Intl.LDMLPluralRule;

/** A key prefix whose `.zero` to `.other` forms are all in the translation file. */
export type PluralBase = {
  [K in MessageKey]: K extends `${infer Base}.other` ? (`${Base}.${PluralCategory}` extends MessageKey ? Base : never) : never;
}[MessageKey];

const pluralRules = new Intl.PluralRules('ar');

/**
 * The form of `base` that Arabic grammar takes for `count`, such as "3 صفوف"
 * but "11 صفاً". `shown` is the count as the screen writes it; it replaces
 * `{count}` in the forms that hold the number.
 */
export function plural(base: PluralBase, count: number, shown: string): string {
  return t(`${base}.${pluralRules.select(count)}`).replace('{count}', shown);
}
