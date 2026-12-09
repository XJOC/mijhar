import { Fragment } from 'react';

import type { Part } from './alertSentence';

// A quoted name and a date are the pieces that carry their own direction inside Arabic text.
const ISOLATED = /(«[^»]*»|\d{4}-\d{2}-\d{2})/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * A date stays in one piece and reads left to right, so a line break never splits it. A quoted name keeps its
 * quotes in the sentence's direction and its letters in their own, so a Latin column name does not turn them over.
 */
function Words({ text }: { text: string }) {
  return (
    <>
      {text.split(ISOLATED).map((piece, index) => {
        const key = `${String(index)}-${piece}`;
        if (DATE.test(piece)) {
          return (
            <bdi key={key} dir="ltr" className="whitespace-nowrap">
              {piece}
            </bdi>
          );
        }
        if (piece.startsWith('«') && piece.endsWith('»')) {
          return (
            <Fragment key={key}>
              «<bdi>{piece.slice(1, -1)}</bdi>»
            </Fragment>
          );
        }
        return <Fragment key={key}>{piece}</Fragment>;
      })}
    </>
  );
}

/** The alert sentence with its settings in ink at 600 and its joining words muted (The Alert Sentence Rule). */
export function SentenceView({ parts, live = false }: { parts: readonly Part[]; live?: boolean }) {
  return (
    <p aria-live={live ? 'polite' : undefined} className="text-control leading-relaxed text-pretty">
      {parts.map((part, index) => (
        <span key={`${String(index)}-${part.text}`} className={part.strong ? 'font-semibold text-ink' : 'text-muted'}>
          <Words text={part.text} />
        </span>
      ))}
    </p>
  );
}
