// The server's password rules (PROJECT_PLAN.md 2.21), checked in the browser first.

export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 128;

/** The server's whole lockout window, used when a 429 arrives without `Retry-After`. */
export const LOCK_FALLBACK_SECONDS = 15 * 60;

/** Length in characters (code points), as the server counts it, not UTF-16 units. */
export function passwordLength(password: string): number {
  return Array.from(password).length;
}

export type PasswordProblem = 'short' | 'long';

export function passwordProblem(password: string): PasswordProblem | undefined {
  const length = passwordLength(password);
  if (length < PASSWORD_MIN) {
    return 'short';
  }
  return length > PASSWORD_MAX ? 'long' : undefined;
}

// No 0/O, 1/l/I: a generated password gets read aloud and retyped.
const ALPHABET = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const GROUP = 5;
const GROUPS = 4;

/** 20 characters from `random` in four hyphen-joined groups; bytes that would bias the pick are skipped. */
export function generatePassword(random: (bytes: Uint8Array<ArrayBuffer>) => void = (bytes) => void crypto.getRandomValues(bytes)): string {
  const limit = 256 - (256 % ALPHABET.length);
  const picked: string[] = [];
  const bytes = new Uint8Array(32);
  while (picked.length < GROUP * GROUPS) {
    random(bytes);
    for (const byte of bytes) {
      if (byte < limit && picked.length < GROUP * GROUPS) {
        picked.push(ALPHABET.charAt(byte % ALPHABET.length));
      }
    }
  }
  const groups: string[] = [];
  for (let index = 0; index < picked.length; index += GROUP) {
    groups.push(picked.slice(index, index + GROUP).join(''));
  }
  return groups.join('-');
}

/** `mm:ss`, for the lock countdown. */
export function formatCountdown(seconds: number): string {
  const left = Math.max(0, Math.ceil(seconds));
  const minutes = String(Math.floor(left / 60)).padStart(2, '0');
  const rest = String(left % 60).padStart(2, '0');
  return `${minutes}:${rest}`;
}

/** Whole minutes left, rounded up, for the sentence a screen reader gets once. */
export function minutesLeft(seconds: number): number {
  return Math.max(1, Math.ceil(seconds / 60));
}
