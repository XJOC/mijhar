import { useEffect, useState } from 'react';

import { pixelContrast, type Hex } from '../../identity/colorMath';
import { THEMES } from '../../identity/themeTokens';
import { loadImage } from './logoFile';

// Enough pixels to average a mark by.
const SIDE = 48;
// The least contrast a mark needs to be seen (WCAG, graphical objects).
const LEAST = 3;

function fadesOn(image: HTMLImageElement, ground: Hex): boolean {
  const canvas = document.createElement('canvas');
  canvas.width = SIDE;
  canvas.height = SIDE;
  const context = canvas.getContext('2d');
  if (context === null) {
    return false;
  }
  context.drawImage(image, 0, 0, SIDE, SIDE);
  const ratio = pixelContrast(context.getImageData(0, 0, SIDE, SIDE).data, ground);
  return ratio !== null && ratio < LEAST;
}

/**
 * Whether the logo at `url` nearly disappears on the dark ground, judged from
 * its opaque pixels. The server reads no pixels, so the browser judges.
 */
export function useFadesOnDark(url: string | null): boolean {
  const [faded, setFaded] = useState<string | null>(null);
  useEffect(() => {
    if (url === null) {
      return;
    }
    let current = true;
    // An image that cannot be read warns of nothing; the slot already says what is wrong with it.
    void loadImage(url).then(
      (image) => {
        if (current && fadesOn(image, THEMES.dark['--color-bg'] ?? '')) {
          setFaded(url);
        }
      },
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [url]);
  return url !== null && faded === url;
}
