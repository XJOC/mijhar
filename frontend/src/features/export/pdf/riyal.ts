import { RIYAL_BOX, RIYAL_PATHS } from '../../../components/riyalShape';
import { raw, type Html } from './html';

/** The riyal symbol as an inline drawing at the cap height of the figure beside it (0.73em, as the page sets it). */
export function riyalMark(color: string, fontSize: number): Html {
  const height = fontSize * 0.73;
  const width = (height * RIYAL_BOX.width) / RIYAL_BOX.height;
  const drawn = RIYAL_PATHS.map((d) => `<path d="${d}"/>`).join('');
  return raw(`<svg viewBox="0 0 ${String(RIYAL_BOX.width)} ${String(RIYAL_BOX.height)}" fill="${color}" style="width:${width.toFixed(2)}px;height:${height.toFixed(2)}px">${drawn}</svg>`);
}
