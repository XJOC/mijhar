import type { SVGProps } from 'react';

// Icons only the builder draws, in the set's own style (DESIGN.md, Shapes): 1.75 stroke, round caps.
// The shared ones (table, link, plus, search, close) come from components/icons.
const PATHS = {
  text: 'M5 7V5h14v2M12 5v14M9 19h6',
  number: 'M10 4L8 20M16 4l-2 16M4 9h16M4 15h15',
  date: 'M6 5h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM4 10h16M9 3v4M15 3v4',
  json: 'M9 4c-2 0-2 1.5-2 4s-1 4-3 4c2 0 3 1.5 3 4s0 4 2 4M15 4c2 0 2 1.5 2 4s1 4 3 4c-2 0-3 1.5-3 4s0 4-2 4',
  other: 'M5 12h.01M12 12h.01M19 12h.01',
  // Stored as numbers or text, and read as something else: an amount, a key, one of a few names.
  money: 'M4 7h16v10H4zM12 14.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4',
  key: 'M14.5 9.5a4 4 0 1 1-2.8-3.8M13.5 8.5L20 15v3h-3v-2h-2v-2',
  tag: 'M4 12l8-8h7v7l-8 8zM15.5 8.5h.01',
  computed: 'M15 4h-2a3 3 0 0 0-3 3v13M6 10h8M14 14l6 6M20 14l-6 6',
  funnel: 'M4 5h16l-6 7v6l-4 2v-8z',
  sum: 'M18 5H6l6 7-6 7h12',
  sort: 'M8 4v16M4 16l4 4 4-4M16 20V4M12 8l4-4 4 4',
  back: 'M9 6l6 6-6 6',
} as const;

export type BuilderIconName = keyof typeof PATHS;

interface BuilderIconProps extends SVGProps<SVGSVGElement> {
  name: BuilderIconName;
  size?: number;
}

export function BuilderIcon({ name, size = 14, className = '', ...props }: BuilderIconProps) {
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
