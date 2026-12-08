// The small set of marks a text card may use (docs/design/tabs.md, "Allowed
// formatting"), read into a tree that RichText.tsx draws with React elements.
// A mark outside the set stays as typed; nothing here produces HTML.

export type Inline =
  | { type: 'text'; text: string }
  | { type: 'strong'; children: Inline[] }
  | { type: 'em'; children: Inline[] }
  | { type: 'link'; href: string; label: string }
  | { type: 'break' };

export type Block =
  | { type: 'paragraph'; children: Inline[] }
  | { type: 'heading'; level: 3 | 4; children: Inline[] }
  | { type: 'list'; ordered: boolean; items: Inline[][] };

// Sticky, so each one is tried at one position of the line.
const STRONG = /\*\*(\S(?:.*?\S)?)\*\*/y;
const EM = /\*([^\s*](?:[^*]*?[^\s*])?)\*/y;
const LINK = /\[([^\]\n]+)\]\(([^)\s]*)\)/y;

const LINK_PREFIX = /^(?:https?:\/\/|mailto:)/i;

/** Whether a link may be drawn as one: http, https or mailto, and a target the browser can parse. */
function isSafeTarget(target: string): boolean {
  if (!LINK_PREFIX.test(target)) {
    return false;
  }
  try {
    new URL(target);
    return true;
  } catch {
    return false;
  }
}

function matchAt(pattern: RegExp, source: string, index: number): RegExpExecArray | null {
  pattern.lastIndex = index;
  return pattern.exec(source);
}

type Mark = { node: Inline; length: number };

/** A link mark at `index`. An image mark (`![..](..)`) is not in the set, and a link to an unsafe target is refused: both stay as typed. */
function readLink(line: string, index: number): Mark | null {
  const image = line[index] === '!';
  if (!image && line[index] !== '[') {
    return null;
  }
  const match = matchAt(LINK, line, image ? index + 1 : index);
  if (match?.[1] === undefined || match[2] === undefined) {
    return null;
  }
  const length = match[0].length + (image ? 1 : 0);
  if (!image && isSafeTarget(match[2])) {
    return { node: { type: 'link', href: match[2], label: match[1] }, length };
  }
  return { node: { type: 'text', text: line.slice(index, index + length) }, length };
}

/** The mark that starts at `index`, with how much of the line it used; null when no mark starts there. */
function readMark(line: string, index: number): Mark | null {
  const strong = matchAt(STRONG, line, index);
  if (strong?.[1] !== undefined) {
    return { node: { type: 'strong', children: parseInline(strong[1]) }, length: strong[0].length };
  }
  const em = matchAt(EM, line, index);
  if (em?.[1] !== undefined) {
    return { node: { type: 'em', children: parseInline(em[1]) }, length: em[0].length };
  }
  return readLink(line, index);
}

function parseInline(line: string): Inline[] {
  const nodes: Inline[] = [];
  let plain = '';
  let index = 0;
  while (index < line.length) {
    const mark = readMark(line, index);
    if (mark === null) {
      plain += line.charAt(index);
      index += 1;
      continue;
    }
    // A refused link is text too, so it joins the text around it.
    if (mark.node.type === 'text') {
      plain += mark.node.text;
    } else {
      if (plain !== '') {
        nodes.push({ type: 'text', text: plain });
        plain = '';
      }
      nodes.push(mark.node);
    }
    index += mark.length;
  }
  if (plain !== '') {
    nodes.push({ type: 'text', text: plain });
  }
  return nodes;
}

type Line =
  | { kind: 'blank' }
  | { kind: 'heading'; level: 3 | 4; text: string }
  | { kind: 'item'; ordered: boolean; text: string }
  | { kind: 'text'; text: string };

const HEADING = /^(#{1,4})\s+(\S.*)$/;
const BULLET = /^[-*]\s+(\S.*)$/;
const NUMBERED = /^\d+\.\s+(\S.*)$/;

function classify(raw: string): Line {
  const line = raw.trim();
  if (line === '') {
    return { kind: 'blank' };
  }
  const heading = HEADING.exec(line);
  if (heading?.[1] !== undefined && heading[2] !== undefined) {
    return { kind: 'heading', level: heading[1].length === 4 ? 4 : 3, text: heading[2] };
  }
  const bullet = BULLET.exec(line);
  if (bullet?.[1] !== undefined) {
    return { kind: 'item', ordered: false, text: bullet[1] };
  }
  const numbered = NUMBERED.exec(line);
  if (numbered?.[1] !== undefined) {
    return { kind: 'item', ordered: true, text: numbered[1] };
  }
  return { kind: 'text', text: line };
}

function paragraphOf(lines: string[]): Block {
  const children: Inline[] = [];
  lines.forEach((line, index) => {
    if (index > 0) {
      children.push({ type: 'break' });
    }
    children.push(...parseInline(line));
  });
  return { type: 'paragraph', children };
}

/** Text in the allowed marks as blocks; anything else in it is kept as typed. */
export function parseRichText(source: string): Block[] {
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  // Whether the previous line was a list item, so the next item joins its list.
  let afterItem = false;
  const closeParagraph = () => {
    if (paragraph.length > 0) {
      blocks.push(paragraphOf(paragraph));
      paragraph = [];
    }
  };
  for (const line of source.split(/\r?\n/).map(classify)) {
    if (line.kind === 'item') {
      closeParagraph();
      const last = blocks.at(-1);
      if (afterItem && last?.type === 'list' && last.ordered === line.ordered) {
        last.items.push(parseInline(line.text));
      } else {
        blocks.push({ type: 'list', ordered: line.ordered, items: [parseInline(line.text)] });
      }
      afterItem = true;
      continue;
    }
    afterItem = false;
    if (line.kind === 'text') {
      paragraph.push(line.text);
      continue;
    }
    closeParagraph();
    if (line.kind === 'heading') {
      blocks.push({ type: 'heading', level: line.level, children: parseInline(line.text) });
    }
  }
  closeParagraph();
  return blocks;
}

/** A link in the text whose target would not be drawn as one; the editor warns about it. */
export function hasUnsafeLink(source: string): boolean {
  const links = new RegExp(LINK.source, 'g');
  return [...source.matchAll(links)].some((match) => match[2] !== undefined && !isSafeTarget(match[2]));
}

function plainText(nodes: readonly Inline[]): string {
  return nodes
    .map((node) => {
      switch (node.type) {
        case 'text':
          return node.text;
        case 'link':
          return node.label;
        case 'break':
          return ' ';
        default:
          return plainText(node.children);
      }
    })
    .join('');
}

/** The first line of the text as plain words: how a list names a text card. */
export function firstLineOf(source: string): string {
  const first = parseRichText(source)[0];
  if (first === undefined) {
    return '';
  }
  if (first.type === 'list') {
    return plainText(first.items[0] ?? []);
  }
  // A paragraph's first line ends at its first break.
  const line = first.type === 'paragraph' ? first.children.slice(0, firstBreak(first.children)) : first.children;
  return plainText(line);
}

function firstBreak(nodes: readonly Inline[]): number {
  const index = nodes.findIndex((node) => node.type === 'break');
  return index === -1 ? nodes.length : index;
}
