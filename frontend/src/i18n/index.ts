import ar from './ar.json';

/** Keys come from the translation file, so a missing or misspelled key is a compile error. */
export type MessageKey = keyof typeof ar;

const messages: Record<MessageKey, string> = ar;

export function t(key: MessageKey): string {
  return messages[key];
}
