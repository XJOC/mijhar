/**
 * The colour maths behind a client's identity: sRGB hex, OKLab and OKLCH,
 * WCAG contrast, and how two colours compare to someone who cannot tell red
 * from green. The server runs the same arithmetic on the same numbers
 * (`crates/bi-server/src/identity/color.rs`), and
 * `identity_vectors.json` holds the two to each other.
 */

/** "#RRGGBB" in upper case. */
export type Hex = string;

type Triple = readonly [number, number, number];

/** Linear sRGB as each colour blindness shows it (Viénot 1999). */
export type Sight = readonly [Triple, Triple, Triple];

export const PROTANOPIA: Sight = [
  [0.11238, 0.88762, 0],
  [0.11238, 0.88762, 0],
  [0.00401, -0.00401, 1],
];

export const DEUTERANOPIA: Sight = [
  [0.29275, 0.70725, 0],
  [0.29275, 0.70725, 0],
  [-0.02234, 0.02234, 1],
];

/** `#RRGGBB` in either case, which is all the server reads; anything else is null. */
export function parseHex(text: string): Hex | null {
  return /^#[0-9a-f]{6}$/i.test(text) ? text.toUpperCase() : null;
}

/** What a person types in a colour field: the `#` may be left out, and `#ABC` stands for `#AABBCC`. */
export function normalizeHex(text: string): Hex | null {
  const digits = text.trim().replace(/^#/, '');
  const long = /^[0-9a-f]{3}$/i.test(digits) ? [...digits].map((digit) => digit + digit).join('') : digits;
  return parseHex(`#${long}`);
}

function channels(hex: Hex): Triple {
  const value = (from: number) => Number.parseInt(hex.slice(from, from + 2), 16) / 255;
  return [value(1), value(3), value(5)];
}

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGamma = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

function linear(hex: Hex): Triple {
  const [r, g, b] = channels(hex);
  return [toLinear(r), toLinear(g), toLinear(b)];
}

function fromLinear(light: Triple): Hex {
  const byte = (value: number) =>
    Math.round(Math.min(1, Math.max(0, toGamma(value))) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${light.map(byte).join('')}`.toUpperCase();
}

function labOfLinear([r, g, b]: Triple): Triple {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function linearOfLab([lightness, a, b]: Triple): Triple {
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

const weighted = ([r, g, b]: Triple) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

const ratio = (x: number, y: number) => (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);

/** WCAG contrast ratio, from 1 to 21. */
export function contrast(a: Hex, b: Hex): number {
  return ratio(weighted(linear(a)), weighted(linear(b)));
}

/**
 * The contrast with `ground` of the average of an image's pixels that are more
 * than half opaque; `rgba` is four bytes a pixel. null when none is.
 */
export function pixelContrast(rgba: Uint8ClampedArray, ground: Hex): number | null {
  let sum = 0;
  let count = 0;
  for (let at = 0; at + 3 < rgba.length; at += 4) {
    const [r = 0, g = 0, b = 0, alpha = 0] = rgba.subarray(at, at + 4);
    if (alpha > 128) {
      sum += weighted([toLinear(r / 255), toLinear(g / 255), toLinear(b / 255)]);
      count += 1;
    }
  }
  return count === 0 ? null : ratio(sum / count, weighted(linear(ground)));
}

/** Lightness, chroma and hue in OKLCH. */
export function lch(hex: Hex): Triple {
  const [lightness, a, b] = labOfLinear(linear(hex));
  return [lightness, Math.hypot(a, b), Math.atan2(b, a)];
}

/** The colour at these OKLCH coordinates. One outside sRGB loses chroma until it fits, never lightness or hue. */
export function fromLch(lightness: number, chroma: number, hue: number): Hex {
  const at = (c: number) => linearOfLab([lightness, c * Math.cos(hue), c * Math.sin(hue)]);
  const fits = (c: number) => at(c).every((channel) => channel >= -1e-4 && channel <= 1 + 1e-4);
  if (fits(chroma)) {
    return fromLinear(at(chroma));
  }
  let low = 0;
  let high = chroma;
  for (let step = 0; step < 20; step += 1) {
    const middle = (low + high) / 2;
    if (fits(middle)) {
      low = middle;
    } else {
      high = middle;
    }
  }
  return fromLinear(at(low));
}

function between(a: Triple, b: Triple): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/** Distance in OKLab. */
export function distance(a: Hex, b: Hex): number {
  return between(labOfLinear(linear(a)), labOfLinear(linear(b)));
}

/** Distance in OKLab as someone with that sight sees the two. */
export function distanceSeen(a: Hex, b: Hex, sight: Sight): number {
  const seen = (hex: Hex) => {
    const [r, g, bl] = linear(hex);
    const row = ([x, y, z]: Triple) => x * r + y * g + z * bl;
    return labOfLinear([row(sight[0]), row(sight[1]), row(sight[2])]);
  };
  return between(seen(a), seen(b));
}
