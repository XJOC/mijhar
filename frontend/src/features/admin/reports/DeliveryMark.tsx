import { t } from '../../../i18n';
import { DELIVERY_WORD, type Delivery } from './reportStatus';

// The dot's colour and the word's: green sent, amber partial or in flight, coral not sent.
const TONE: Record<Delivery, { dot: string | null; word: string }> = {
  sent: { dot: 'bg-up', word: 'text-ink-2' },
  partial: { dot: 'bg-warn', word: 'font-medium text-warn' },
  failed: { dot: 'bg-down', word: 'font-medium text-down' },
  missed: { dot: 'bg-down', word: 'font-medium text-down' },
  unfinished: { dot: 'bg-warn', word: 'font-medium text-warn' },
  sending: { dot: 'bg-warn animate-pulse motion-reduce:animate-none', word: 'text-ink-2' },
  new: { dot: null, word: 'text-muted' },
};

/** A dot and a word: how the last send ended (The Delivery Record Rule). */
export function DeliveryMark({ delivery }: { delivery: Delivery }) {
  const tone = TONE[delivery];
  return (
    <span className={`inline-flex items-center gap-1.5 text-label whitespace-nowrap ${tone.word}`}>
      {tone.dot !== null && <span aria-hidden="true" className={`size-1.75 shrink-0 rounded-full ${tone.dot}`} />}
      {t(DELIVERY_WORD[delivery])}
    </span>
  );
}
