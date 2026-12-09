import alyamama from '../../../assets/fonts/alyamama-arabic.woff2?url';
import plex400 from '../../../assets/fonts/ibm-plex-sans-arabic-latin-400.woff2?url';
import plex500 from '../../../assets/fonts/ibm-plex-sans-arabic-latin-500.woff2?url';
import plex600 from '../../../assets/fonts/ibm-plex-sans-arabic-latin-600.woff2?url';
import mono from '../../../assets/fonts/jetbrains-mono-latin.woff2?url';

export const FONT_UI = 'Alyamama';
export const FONT_LATIN = 'IBM Plex Sans Arabic';
export const FONT_MONO = 'JetBrains Mono';

/** The order a character looks for its face in: Arabic in Alyamama, Latin in Plex, as the page does (tokens.css). */
export const FONT_STACK = [FONT_UI, FONT_LATIN, FONT_MONO];

interface FontFile {
  name: string;
  weight: number;
  url: string;
}

// The same woff2 files the page's @font-face rules load, so they are cached already.
const FILES: readonly FontFile[] = [
  { name: FONT_UI, weight: 400, url: alyamama },
  { name: FONT_LATIN, weight: 400, url: plex400 },
  { name: FONT_LATIN, weight: 500, url: plex500 },
  { name: FONT_LATIN, weight: 600, url: plex600 },
  { name: FONT_MONO, weight: 400, url: mono },
];

export interface LoadedFont {
  name: string;
  weight: number;
  data: Uint8Array;
}

let loaded: Promise<LoadedFont[]> | null = null;

async function fetchFont(file: FontFile, signal: AbortSignal): Promise<LoadedFont> {
  const response = await fetch(file.url, { signal });
  if (!response.ok) {
    throw new Error(`font ${file.name} ${String(file.weight)} did not load`);
  }
  return { name: file.name, weight: file.weight, data: new Uint8Array(await response.arrayBuffer()) };
}

/**
 * The font files, fetched once for the page's life (about 100 KB in all).
 * A failed or cancelled attempt is not kept, so the next export tries again.
 */
export function loadFonts(signal: AbortSignal): Promise<LoadedFont[]> {
  loaded ??= Promise.all(FILES.map((file) => fetchFont(file, signal))).catch((error: unknown) => {
    loaded = null;
    throw error;
  });
  return loaded;
}
