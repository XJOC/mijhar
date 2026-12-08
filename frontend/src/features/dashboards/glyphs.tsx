/*
 * Line glyphs the shared icon set (components/icons.tsx) does not have yet:
 * the same 16px, 1.75 stroke, round caps and joins, drawn in currentColor.
 * They sit here because that file is outside the tabs track; move them there
 * when the set is next opened.
 */
const PATHS = {
  check: 'M5 12.5l4.5 4.5L19 7.5',
  info: 'M20.5 12a8.5 8.5 0 1 1-17 0 8.5 8.5 0 0 1 17 0zM12 11v5M12 8h.01',
  kpi: 'M3 9h10M3 14h6M15 16l3-5.5 3 5.5z',
  line: 'M3 17l5-6 4 3 8-8',
  bars: 'M4 6h9M4 12h15M4 18h6',
  table: 'M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM3 10h18M9 10v9',
  text: 'M4 6h16M4 10h16M4 14h10M4 18h13',
  heading: 'M6 4v8M14 4v8M6 8h8M4 16h16M4 20h11',
  inlineHeading: 'M6 5v14M15 5v14M6 12h9M18.5 11.5l1.8-1.2V19',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  bold: 'M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z',
  italic: 'M11 5h7M6 19h7M14.5 5l-5 14',
  bulletList: 'M10 6h10M10 12h10M10 18h10M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  numberList: 'M10 6h10M10 12h10M10 18h10M4 4.5l1.5-.5v5M3.6 14.2c.3-.8 2.4-.9 2.4.3 0 1-2.4 1.8-2.4 3.5h2.5',
} as const;

export type GlyphName = keyof typeof PATHS;

export function Glyph({ name, size = 16, className = '' }: { name: GlyphName; size?: number; className?: string }) {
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
      className={`shrink-0 ${className}`}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
