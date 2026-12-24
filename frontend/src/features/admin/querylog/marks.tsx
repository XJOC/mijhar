import type { ReactNode } from 'react';

import type { Tone } from './logWords';

const DOT: Record<Tone, string> = { quiet: 'bg-prev', warn: 'bg-warn', down: 'bg-down' };

/** A dot and a word: a state is never told by colour alone. */
export function Dot({ tone, className = '', children }: { tone: Tone; className?: string; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.75 text-label whitespace-nowrap ${tone === 'quiet' ? 'text-ink-2' : 'text-ink'} ${className}`}>
      <span aria-hidden="true" className={`size-1.75 shrink-0 rounded-full ${DOT[tone]}`} />
      {children}
    </span>
  );
}

// A run of digits with what holds it together: "5,000", "09:12", "1–50".
const DIGITS = /(\d(?:[\d,.:–]*\d)?)/;

/** A sentence with its figures in the figures' face, each reading left to right. Not for names, which keep their own face. */
export function Figures({ text, small = false }: { text: string; small?: boolean }) {
  return (
    <>
      {text.split(DIGITS).map((piece, index) =>
        index % 2 === 0 ? (
          piece
        ) : (
          <span key={`${String(index)}-${piece}`} dir="ltr" className={`font-figure ${small ? 'text-figure-small' : 'text-figure'}`}>
            {piece}
          </span>
        ),
      )}
    </>
  );
}
