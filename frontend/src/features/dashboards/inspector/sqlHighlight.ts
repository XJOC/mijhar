/**
 * A small SQL colourer for the read-only SQL block beside the board. The
 * editor's CodeMirror stays in the editor's chunk; this reads well enough for
 * a query one looks at and does not parse anything the server decides.
 */
export type SqlTokenKind = 'keyword' | 'function' | 'param' | 'optional' | 'comment' | 'text';

export interface SqlToken {
  kind: SqlTokenKind;
  text: string;
}

const KEYWORDS = new Set(
  `SELECT FROM WHERE AND OR NOT AS ON JOIN LEFT RIGHT INNER OUTER CROSS FULL GROUP BY ORDER HAVING LIMIT OFFSET
   UNION ALL DISTINCT CASE WHEN THEN ELSE END IN IS NULL LIKE BETWEEN EXISTS WITH RECURSIVE DESC ASC INTERVAL
   DAY WEEK MONTH QUARTER YEAR HOUR MINUTE SECOND TRUE FALSE OVER PARTITION ROWS USING`.split(/\s+/),
);

// Comments, strings and quoted names first, so words inside them are not coloured.
const TOKEN =
  /--[^\n]*|#[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|'(?:[^'\\]|\\.)*'?|"(?:[^"\\]|\\.)*"?|`[^`]*`?|\{\{[^{}\n]*\}\}|\[\[|\]\]|[A-Za-z_][A-Za-z0-9_]*/g;

function classify(match: string, rest: string): SqlTokenKind {
  if (match.startsWith('--') || match.startsWith('#') || match.startsWith('/*')) {
    return 'comment';
  }
  if (match.startsWith('{{')) {
    return 'param';
  }
  if (match === '[[' || match === ']]') {
    return 'optional';
  }
  if (/^[A-Za-z_]/.test(match)) {
    if (KEYWORDS.has(match.toUpperCase())) {
      return 'keyword';
    }
    return /^\s*\(/.test(rest) ? 'function' : 'text';
  }
  return 'text';
}

function pushText(tokens: SqlToken[], kind: SqlTokenKind, text: string) {
  const last = tokens.at(-1);
  if (last !== undefined && last.kind === kind) {
    last.text += text;
  } else if (text !== '') {
    tokens.push({ kind, text });
  }
}

/** The query as lines of coloured tokens; a comment that spans lines is split at each line end. */
export function highlightSql(sql: string): SqlToken[][] {
  const tokens: SqlToken[] = [];
  let last = 0;
  for (const match of sql.matchAll(TOKEN)) {
    pushText(tokens, 'text', sql.slice(last, match.index));
    pushText(tokens, classify(match[0], sql.slice(match.index + match[0].length)), match[0]);
    last = match.index + match[0].length;
  }
  pushText(tokens, 'text', sql.slice(last));

  const lines: SqlToken[][] = [[]];
  for (const token of tokens) {
    token.text.split('\n').forEach((part, index) => {
      if (index > 0) {
        lines.push([]);
      }
      if (part !== '') {
        lines.at(-1)?.push({ kind: token.kind, text: part });
      }
    });
  }
  return lines;
}
