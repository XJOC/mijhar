/**
 * The letter that stands for a name in a monogram or avatar. The Arabic
 * article "ال" is skipped, so "المتجر" gives "م" and not the same "ا" as most
 * names. An empty name falls back to `fallback`, such as the email.
 */
export function initialOf(name: string, fallback = ''): string {
  const text = name.trim() === '' ? fallback.trim() : name.trim();
  const word = text.startsWith('ال') && text.length > 2 ? text.slice(2) : text;
  return word.charAt(0).toUpperCase();
}
