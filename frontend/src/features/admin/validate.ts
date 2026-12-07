import type { MessageKey } from '../../i18n';


// The same checks the server makes (routes/admin/*.rs), run before sending so
// a typing mistake is shown under its field instead of as one 422 for the form.

export function isBlank(text: string): boolean {
  return text.trim() === '';
}

/** One `@` between two non-empty parts, and no whitespace. */
export function isEmail(text: string): boolean {
  if (/\s/.test(text)) {
    return false;
  }
  const at = text.indexOf('@');
  return at > 0 && at < text.length - 1 && !text.includes('@', at + 1);
}

/** Lowercase letters, digits and dashes. */
export function isSlug(text: string): boolean {
  return /^[a-z0-9-]+$/.test(text);
}

/** Uppercase letters, digits and underscores, as in SALES_DB_URL. */
export function isEnvKey(text: string): boolean {
  return /^[A-Z0-9_]+$/.test(text);
}

/** A whole number above zero typed into a text field, or null when it is not one. */
export function parsePositiveInt(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d+$/.test(trimmed)) {
    return null;
  }
  const value = Number(trimmed);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

/** Per-field messages from a check that runs before sending; an empty object means the form may be sent. */
export type FieldErrors<Field extends string> = Partial<Record<Field, MessageKey>>;

export function hasErrors(errors: FieldErrors<string>): boolean {
  return Object.keys(errors).length > 0;
}
