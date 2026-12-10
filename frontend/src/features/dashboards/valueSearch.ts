import type { ValueOption } from './valueList';

const LETTER_FORMS: Readonly<Record<string, string>> = {
  أ: 'ا',
  إ: 'ا',
  آ: 'ا',
  ٱ: 'ا',
  ة: 'ه',
  ى: 'ي',
  ؤ: 'و',
  ئ: 'ي',
};
// Tashkeel (U+064B to U+0670) and tatweel (U+0640): marks that change no letter.
const DROPPED = /[ً-ٰـ]/;
export const ARTICLE = 'ال';

export interface Folded {
  text: string;
  /** For each folded letter, its offset in the original text. */
  map: number[];
}

/** The search's reading of a text: marks dropped, letter forms unified, Latin lowercased (DESIGN.md, Filter value list). */
export function foldText(source: string): Folded {
  let text = '';
  const map: number[] = [];
  for (let at = 0; at < source.length; at += 1) {
    const letter = source.charAt(at);
    if (!DROPPED.test(letter)) {
      const folded = LETTER_FORMS[letter] ?? letter.toLowerCase();
      text += folded;
      for (let part = 0; part < folded.length; part += 1) {
        map.push(at);
      }
    }
  }
  return { text, map };
}

/** The words of a query; a leading "ال" goes from a word longer than 3 letters, since names are listed with or without it. */
export function queryWords(query: string): string[] {
  return foldText(query.trim())
    .text.split(/\s+/)
    .filter((word) => word !== '')
    .map((word) => (word.length > 3 && word.startsWith(ARTICLE) ? word.slice(ARTICLE.length) : word));
}

/** How early the word sits: 3 at the start of the name, 2 at the start of a word, 1 anywhere. */
function rank(folded: string, word: string): number {
  if (folded.startsWith(word) || folded.startsWith(ARTICLE + word)) {
    return 3;
  }
  const atWordStart = folded.split(' ').some((part) => part.startsWith(word) || part.startsWith(ARTICLE + word));
  return atWordStart ? 2 : 1;
}

export interface SearchHit {
  option: ValueOption;
  /** The option's place in the list, which breaks ties between equal ranks. */
  index: number;
  /** Matched stretches of the original label, as [start, end) offsets. */
  marks: [number, number][];
}

function matchOption(option: ValueOption, index: number, words: readonly string[]): { hit: SearchHit; score: number } | null {
  const folded = foldText(option.label);
  const marks: [number, number][] = [];
  let score = 0;
  for (const word of words) {
    const at = folded.text.indexOf(word);
    if (at < 0) {
      return null;
    }
    const last = folded.map[at + word.length - 1] ?? 0;
    marks.push([folded.map[at] ?? 0, last + 1]);
    score += rank(folded.text, word);
  }
  return { hit: { option, index, marks }, score };
}

/**
 * The options that hold every word of the query, best rank first and in list
 * order within a rank. An empty query keeps the whole list as it is.
 */
export function searchOptions(options: readonly ValueOption[], query: string): SearchHit[] {
  const words = queryWords(query);
  if (words.length === 0) {
    return options.map((option, index) => ({ option, index, marks: [] }));
  }
  const found: { hit: SearchHit; score: number }[] = [];
  options.forEach((option, index) => {
    const match = matchOption(option, index, words);
    if (match !== null) {
      found.push(match);
    }
  });
  return found.sort((a, b) => b.score - a.score || a.hit.index - b.hit.index).map((match) => match.hit);
}

export interface MarkPart {
  text: string;
  hit: boolean;
}

/** The label cut where the matches start and stop, so the screen can weight the matched letters. */
export function markParts(label: string, marks: readonly [number, number][]): MarkPart[] {
  const on = new Array<boolean>(label.length).fill(false);
  for (const [from, to] of marks) {
    on.fill(true, from, to);
  }
  const parts: MarkPart[] = [];
  for (let at = 0; at < label.length; at += 1) {
    const hit = on[at] === true;
    const last = parts.at(-1);
    if (last !== undefined && last.hit === hit) {
      last.text += label.charAt(at);
    } else {
      parts.push({ text: label.charAt(at), hit });
    }
  }
  return parts;
}
