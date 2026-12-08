import type { SVGProps } from 'react';

// components/icons.tsx has no check, search or warning mark yet. These follow
// its rules (16px, 1.75 stroke, round caps, currentColor) until they move there.
const PATHS = {
  check: 'M5 12.5l4.5 4.5L19 7.5',
  search: 'M4.5 11a6.5 6.5 0 1 0 13 0 6.5 6.5 0 1 0-13 0zM16 16l4 4',
  warn: 'M12 4l9 16H3zM12 10v4M12 17h.01',
} as const;

interface GlyphProps extends SVGProps<SVGSVGElement> {
  name: keyof typeof PATHS;
  size?: number;
}

export function Glyph({ name, size = 16, className = '', ...props }: GlyphProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
      className={`shrink-0 ${className}`}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
