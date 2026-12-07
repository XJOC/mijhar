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
