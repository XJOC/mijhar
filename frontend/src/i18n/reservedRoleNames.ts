/**
 * What the admin role is called on screen, in both languages: a written role
 * with one of these names could not be told apart from it. The server refuses
 * both, the stored name by its unique index and the English one by rule.
 */
export const RESERVED_ROLE_NAMES: readonly string[] = ['مدير', 'admin'];
