import type { Part } from './alertSentence';

/** The alert sentence with its settings in ink at 600 and its joining words muted (The Alert Sentence Rule). */
export function SentenceView({ parts, live = false }: { parts: readonly Part[]; live?: boolean }) {
  return (
    <p aria-live={live ? 'polite' : undefined} className="text-control leading-relaxed text-pretty">
      {parts.map((part, index) => (
        <span key={`${String(index)}-${part.text}`} className={part.strong ? 'font-semibold text-ink' : 'text-muted'}>
          {part.text}
        </span>
      ))}
    </p>
  );
}
