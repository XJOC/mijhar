import { useMemo } from 'react';

import { highlightSql, type SqlTokenKind } from './sqlHighlight';

const KIND_CLASS: Record<SqlTokenKind, string> = {
  keyword: 'text-syntax-keyword',
  function: 'text-syntax-function',
  param: 'text-syntax-param',
  optional: 'text-syntax-comment',
  comment: 'text-syntax-comment',
  text: '',
};

/** The query on the ground, left to right, with line numbers; long lines scroll, never wrap. */
export function SqlBlock({ sql, label }: { sql: string; label: string }) {
  const lines = useMemo(() => highlightSql(sql), [sql]);
  return (
    <pre
      dir="ltr"
      aria-label={label}
      tabIndex={0}
      className="overflow-x-auto rounded-md border border-seam bg-bg py-2.5 text-start font-mono text-code"
    >
      {lines.map((tokens, index) => (
        <div key={index} className="pe-3.5 whitespace-pre">
          <span aria-hidden="true" className="me-3 inline-block w-7.5 text-end text-syntax-comment select-none">
            {index + 1}
          </span>
          {tokens.map((token, at) => (
            <span key={at} className={KIND_CLASS[token.kind]}>
              {token.text}
            </span>
          ))}
        </div>
      ))}
    </pre>
  );
}
