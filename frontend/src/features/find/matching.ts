// How the search reads a name: the folding is the filter value list's, and a
// name's `_` and `-` count as spaces, so "order items" finds `order_items`.
import { foldText, queryWords } from '../dashboards/valueSearch';

const ARTICLE = 'ال';

// One character for one, so the folding's map back to the name still holds.
function spaced(text: string): string {
  return text.replace(/[_-]/g, ' ');
}

/** A name as the search compares it. Worked out once for each name of the index. */
export function foldName(name: string): string {
  return spaced(foldText(name).text);
}

/** The words of what was typed: every one of them must be in a name. */
export function searchWords(query: string): string[] {
  return queryWords(spaced(query));
}

interface Found {
  /** 4 for the whole name, 3 for its start, 2 for a word's start, 1 elsewhere. */
  score: number;
  /** Where the word starts in the folded name. */
  at: number;
}

/** The best place of one word in a folded name. A name or a word of it may carry "ال" before what was typed. */
function findWord(folded: string, word: string): Found | null {
  const first = folded.indexOf(word);
  if (first < 0) {
    return null;
  }
  const behindArticle = ARTICLE + word;
  if (folded === word || folded === behindArticle) {
    return { score: 4, at: folded.length - word.length };
  }
  if (first === 0 || folded.startsWith(behindArticle)) {
    return { score: 3, at: first === 0 ? 0 : ARTICLE.length };
  }
  for (let space = folded.indexOf(' '); space >= 0; space = folded.indexOf(' ', space + 1)) {
    const start = space + 1;
    if (folded.startsWith(word, start)) {
      return { score: 2, at: start };
    }
    if (folded.startsWith(behindArticle, start)) {
      return { score: 2, at: start + ARTICLE.length };
    }
  }
  return { score: 1, at: first };
}

/** The rank of a folded name for the words: the sum of each word's score, or null when one of them is not in it. */
export function matchScore(folded: string, words: readonly string[]): number | null {
  let score = 0;
  for (const word of words) {
    const found = findWord(folded, word);
    if (found === null) {
      return null;
    }
    score += found.score;
  }
  return words.length === 0 ? null : score;
}

/** The matched stretches of the name as written, as [start, end) offsets, each keeping the marks of its last letter. */
export function matchMarks(name: string, words: readonly string[]): [number, number][] {
  const folded = foldText(name);
  const text = spaced(folded.text);
  return words.flatMap((word): [number, number][] => {
    const found = findWord(text, word);
    if (found === null) {
      return [];
    }
    const start = folded.map[found.at] ?? 0;
    return [[start, folded.map[found.at + word.length] ?? name.length]];
  });
}
