import { language, plural, t } from '.';

/** The list as the language writes it: "a وb وc" in Arabic, "a, b, and c" in English. */
export function joinWith(code: string, items: readonly string[]): string {
  return new Intl.ListFormat(code, { style: 'long', type: 'conjunction' }).format(items);
}

/** `joinWith` in the page's language; every screen that joins names or phrases goes through here. */
export function joinList(items: readonly string[]): string {
  return joinWith(language.code, items);
}

/** "3 of 4 columns and 2 rows": a card's size on the board, as the editor's preview lines write it. */
export function sizeWords(width: number, height: number): string {
  return joinList([t('editor.width_of').replace('{count}', String(width)), plural('table.rows', height, String(height))]);
}
