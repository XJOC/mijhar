import { t } from '../../../i18n';
import type { PickedLogo } from './draft';

const MAX_BYTES = 512 * 1024;
// Twice the largest height a logo is shown at.
const MIN_RASTER_HEIGHT = 112;
const TYPES: readonly string[] = ['image/svg+xml', 'image/png', 'image/webp'];

export const LOGO_ACCEPT = ['.svg', '.png', '.webp', ...TYPES].join(',');

export type FileProblem =
  | { kind: 'type' }
  | { kind: 'size'; kilobytes: number }
  | { kind: 'height'; height: number }
  | { kind: 'unreadable' };

const formatter = new Intl.NumberFormat('en-US');

export const kilobytes = (bytes: number) => Math.max(1, Math.round(bytes / 1024));

export function problemText(problem: FileProblem): string {
  switch (problem.kind) {
    case 'type':
      return `${t('errors.identity_logo_type')}.`;
    case 'size':
      return t('identity.logo_size').replace('{size}', formatter.format(problem.kilobytes));
    case 'height':
      return t('identity.logo_height').replace('{height}', formatter.format(problem.height));
    case 'unreadable':
      return t('identity.logo_unreadable');
  }
}

/** What is wrong with a file before it is opened. The server judges again, from the file's bytes. */
export function checkFile(file: { type: string; size: number }): FileProblem | null {
  if (!TYPES.includes(file.type)) {
    return { kind: 'type' };
  }
  return file.size > MAX_BYTES ? { kind: 'size', kilobytes: kilobytes(file.size) } : null;
}

const pixels = (value: string | null) => {
  const number = Number(value?.trim().replace(/px$/, ''));
  return Number.isFinite(number) && number > 0 ? number : null;
};

/** The size of an SVG as the server reads it: `width` and `height` in pixels, else the shape of its `viewBox`. */
export function svgSize(attribute: (name: string) => string | null): { width: number; height: number } | null {
  const box = attribute('viewBox')?.split(/[\s,]+/).filter((part) => part !== '') ?? [];
  const width = pixels(attribute('width'));
  const height = pixels(attribute('height'));
  const [boxWidth, boxHeight] = [pixels(box[2] ?? null), pixels(box[3] ?? null)];
  if (width !== null && height !== null) {
    return { width: Math.round(width), height: Math.round(height) };
  }
  return boxWidth !== null && boxHeight !== null ? { width: Math.round(boxWidth), height: Math.round(boxHeight) } : null;
}

export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('the image did not load'));
    image.src = url;
  });
}

async function sizeOf(file: File, image: HTMLImageElement) {
  if (file.type !== 'image/svg+xml') {
    return { width: image.naturalWidth, height: image.naturalHeight };
  }
  // A browser makes up a size for an SVG that names none, so the file is asked.
  const root = new DOMParser().parseFromString(await file.text(), 'image/svg+xml').documentElement;
  return svgSize((name) => root.getAttribute(name));
}

/** Opens a chosen file: the logo with its size and an object URL, or why it cannot be one. */
export async function readLogo(file: File): Promise<PickedLogo | FileProblem> {
  const problem = checkFile(file);
  if (problem !== null) {
    return problem;
  }
  const url = URL.createObjectURL(file);
  const refuse = (reason: FileProblem) => {
    URL.revokeObjectURL(url);
    return reason;
  };
  try {
    const size = await sizeOf(file, await loadImage(url));
    if (size === null) {
      return refuse({ kind: 'unreadable' });
    }
    if (file.type !== 'image/svg+xml' && size.height < MIN_RASTER_HEIGHT) {
      return refuse({ kind: 'height', height: size.height });
    }
    return { file, url, ...size };
  } catch {
    return refuse({ kind: 'unreadable' });
  }
}
