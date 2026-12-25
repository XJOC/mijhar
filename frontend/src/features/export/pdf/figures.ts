import { splitFraction } from '../../dashboards/charts/figureWidth';
import { FONT_FIGURE } from './fonts';
import { div, isolate, smart, span, txt, type Html } from './html';
import { currencyMark } from './sign';

export const FIGURE = `font-family:'${FONT_FIGURE}'`;

/** A figure; an amount carries the currency's sign on its left, in any direction (SAMA rule 2). */
export function figure(text: string, amount: boolean, color: string, size: number, weight = 600): Html {
  const style = `${FIGURE};font-size:${String(size)}px;font-weight:${String(weight)};color:${color};white-space:nowrap`;
  if (!amount) {
    return isolate(txt(text), style);
  }
  return div(`display:flex;direction:ltr;align-items:center;gap:${String(Math.round(size * 0.25))}px;${style}`, [currencyMark(color, size), span('', txt(text))]);
}

/** A card's own number: bold, a large one's fraction small and light so the eye takes the amount first. At the start of its line. */
export function bigFigure(text: string, amount: boolean, color: string, size: number): Html {
  const [whole, fraction] = splitFraction(text);
  // A date is words, which read in the page's own direction.
  const digits = fraction === '' ? smart(whole) : isolate([txt(whole), span(`font-size:${(size * 0.46).toFixed(1)}px;font-weight:500;opacity:0.8`, txt(fraction))]);
  // The line flows with the page's direction, so the number stands under its card's title.
  return div(`display:flex;line-height:1.08;${FIGURE};font-size:${size.toFixed(1)}px;font-weight:700;color:${color}`, [
    div(`display:flex;${amount ? 'direction:ltr;' : ''}align-items:center;gap:${String(Math.round(size * 0.14))}px`, [amount ? currencyMark(color, size) : null, span('display:block;white-space:nowrap', digits)]),
  ]);
}
