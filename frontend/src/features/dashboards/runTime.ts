import { CLOCK_LOCALE } from '../../i18n';

// A 24-hour clock with Latin digits, matching how the rest of the page writes numbers.
const TIME_FORMAT = new Intl.DateTimeFormat(CLOCK_LOCALE, { hour: '2-digit', minute: '2-digit', second: '2-digit' });

/** When a widget's result arrived, as hh:mm:ss in the browser's time zone. */
export function formatRunTime(epochMs: number): string {
  return TIME_FORMAT.format(epochMs);
}
