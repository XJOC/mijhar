import { currency, currencySign, RIYAL } from '../../../components/currency';
import { RIYAL_BOX, RIYAL_PATHS } from '../../../components/riyalShape';
import { raw, span, txt, type Html } from './html';

// What the embedded faces can write. Any other sign would print as a blank, so the code's letters stand there.
const PRINTABLE = /^[\p{ASCII}€£¥\p{Script=Arabic}]+$/u;

/** The riyal symbol as an inline drawing at the cap height of the figure beside it (0.73em, as the page sets it). */
function riyalMark(color: string, fontSize: number): Html {
  const height = fontSize * 0.73;
  const width = (height * RIYAL_BOX.width) / RIYAL_BOX.height;
  const drawn = RIYAL_PATHS.map((d) => `<path d="${d}"/>`).join('');
  return raw(`<svg viewBox="0 0 ${String(RIYAL_BOX.width)} ${String(RIYAL_BOX.height)}" fill="${color}" style="width:${width.toFixed(2)}px;height:${height.toFixed(2)}px">${drawn}</svg>`);
}

/** The currency's sign as the page writes it, where the file's fonts have it. */
export function currencyMark(color: string, fontSize: number): Html {
  const code = currency();
  if (code === RIYAL) {
    return riyalMark(color, fontSize);
  }
  const sign = currencySign(code);
  return span('', txt(PRINTABLE.test(sign) ? sign : code));
}
