import { language, plural, t, type MessageKey } from '.';

/** The list as the language writes it: "a وb وc" in Arabic, "a, b, and c" in English. */
export function joinWith(code: string, items: readonly string[]): string {
  return new Intl.ListFormat(code, { style: 'long', type: 'conjunction' }).format(items);
}

/** `joinWith` in the page's language; every screen that joins names or phrases goes through here. */
export function joinList(items: readonly string[]): string {
  return joinWith(language.code, items);
}

const WIDTH_LABELS: Record<number, MessageKey> = {
  6: 'card_size.quarter',
  8: 'card_size.third',
  12: 'card_size.half',
  16: 'card_size.two_thirds',
  18: 'card_size.three_quarters',
  24: 'card_size.full',
};

export function widthLabel(width: number): string {
  const label = WIDTH_LABELS[width];
  return label === undefined ? t('editor.width_of').replace('{count}', String(width)) : t(label);
}

export function sizeWords(width: number, height: number): string {
  return joinList([widthLabel(width), plural('table.rows', height, String(height))]);
}
