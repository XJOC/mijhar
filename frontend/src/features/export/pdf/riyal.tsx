import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';

import { RiyalSymbol } from '../../../components/Riyal';
import { raw, type Html } from './html';

interface Symbol {
  viewBox: string;
  paths: string[];
}

let cached: Symbol | null = null;

/**
 * The symbol's drawing, read from the component the page uses, so the PDF
 * never carries a second copy of SAMA's paths. Drawn once into a detached node.
 */
function readSymbol(): Symbol {
  if (cached !== null) {
    return cached;
  }
  const host = document.createElement('div');
  const root = createRoot(host);
  flushSync(() => root.render(<RiyalSymbol />));
  const svg = host.querySelector('svg');
  cached = {
    viewBox: svg?.getAttribute('viewBox') ?? '0 0 1124.14 1256.39',
    paths: [...host.querySelectorAll('path')].map((path) => path.getAttribute('d') ?? ''),
  };
  root.unmount();
  return cached;
}

/** The riyal symbol as an inline drawing at the cap height of the figure beside it (0.73em, as the page sets it). */
export function riyalMark(color: string, fontSize: number): Html {
  const { viewBox, paths } = readSymbol();
  const height = fontSize * 0.73;
  const width = height * 0.895;
  const drawn = paths.map((d) => `<path d="${d}"/>`).join('');
  return raw(`<svg viewBox="${viewBox}" fill="${color}" style="width:${width.toFixed(2)}px;height:${height.toFixed(2)}px">${drawn}</svg>`);
}
