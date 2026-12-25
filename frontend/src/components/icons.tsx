import type { SVGProps } from 'react';

/*
 * The icon set (DESIGN.md, Shapes): 18px line icons, 1.75 stroke, round caps
 * and joins, drawn in currentColor. Every icon is decorative; the control
 * that holds it carries the Arabic label.
 */
const PATHS = {
  menu: 'M4 7h16M4 12h16M4 17h16',
  close: 'M6 6l12 12M18 6L6 18',
  sql: 'M8 7l-5 5 5 5M16 7l5 5-5 5',
  refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
  download: 'M12 4v11m0 0l-4-4m4 4l4-4M5 20h14',
  upload: 'M12 15V4m0 0-4 4m4-4 4 4M5 20h14',
  copy: 'M9 8h11v12H9zM15 8V4H4v12h5',
  chevronDown: 'M6 9l6 6 6-6',
  // Drawn for right to left (undo turns back toward the start); the caller mirrors them in ltr.
  undo: 'M15 14l5-5-5-5M20 9H9a5 5 0 0 0 0 10h4',
  redo: 'M9 14L4 9l5-5M4 9h11a5 5 0 0 1 0 10h-4',
  // Points toward where reading goes: drawn for left to right, mirrored in rtl by the caller's class.
  chevronForward: 'M9 6l6 6-6 6',
  updown: 'M8 9l4-4 4 4M8 15l4 4 4-4',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  edit: 'M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4',
  play: 'M8 5l11 7-11 7z',
  clock: 'M12 8v4l2.5 2M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0z',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  // The grid with its last cell still to fill: a new dashboard.
  gridPlus: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM16.5 13v7M13 16.5h7',
  table: 'M4 5h16v14H4zM4 10h16M10 10v9',
  // The build mark, the one glyph of "builds here": a pencil on a square.
  build: 'M11 5H5.5A1.5 1.5 0 0 0 4 6.5v12A1.5 1.5 0 0 0 5.5 20h12a1.5 1.5 0 0 0 1.5-1.5V13M17.5 3.5a2.1 2.1 0 0 1 3 3L12.5 14.5l-4 1 1-4z',
  badge: 'M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM9 3.5h6v3H9zM8 17c.5-2 2-3 4-3s3.5 1 4 3M12 9a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
  trash: 'M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v5M14 11v5',
  users: 'M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20c1-3.2 3.3-5 6-5s5 1.8 6 5M16 4.5a3.5 3.5 0 0 1 0 7M18 15c1.6.6 2.6 2.4 3 5',
  database: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
  lock: 'M6 11h12v9H6zM9 11V8a3 3 0 0 1 6 0v3',
  home: 'M4 11l8-7 8 7M6 9.5V20h12V9.5M10 20v-5.5h4V20',
  // The identity page of the settings.
  palette: 'M12 3a9 9 0 1 0 0 18c1 0 1.6-.7 1.6-1.6 0-.9-.8-1.3-.8-2.3 0-1 .8-1.6 1.8-1.6H17a4 4 0 0 0 4-4C21 6.8 17 3 12 3zM7.5 12h.01M9.5 8h.01M14.5 8h.01',
  // A gear, the settings button of the top bar.
  settings: 'M10 5.3L10.4 2.6L13.6 2.6L14 5.3L15.3 5.8L17.4 4.2L19.8 6.6L18.2 8.7L18.7 10L21.4 10.4L21.4 13.6L18.7 14L18.2 15.3L19.8 17.4L17.4 19.8L15.3 18.2L14 18.7L13.6 21.4L10.4 21.4L10 18.7L8.7 18.2L6.6 19.8L4.2 17.4L5.8 15.3L5.3 14L2.6 13.6L2.6 10.4L5.3 10L5.8 8.7L4.2 6.6L6.6 4.2L8.7 5.8zM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0z',
  // A panel with its column at the right; the caller mirrors it where the column sits at the left.
  panelStart: 'M4 5h16v14H4zM14 5v14',
  folder: 'M3 7h6l2 2h10v10H3z',
  sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  moon: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z',
  logout: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10',
  plus: 'M12 5v14M5 12h14',
  arrowUp: 'M12 19V5M6 11l6-6 6 6',
  arrowDown: 'M12 5v14M6 13l6 6 6-6',
  // Three dots in a row, as rings of radius 1 so the stroke fills them.
  more: 'M4 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0zM11 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0zM18 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0z',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  // A saved question, and the way to keep a card's query as one.
  bookmark: 'M7 4h10v16l-5-3.5L7 20z',
  bookmarkPlus: 'M7 4h10v16l-5-3.5L7 20zM12 7.5v5M9.5 10h5',
  // Leaves for another page; the caller mirrors it in rtl.
  open: 'M14 5h5v5M19 5l-8 8M18 14v5H5V6h5',
  // Into another place, such as a card into another tab; the caller mirrors it in rtl.
  moveInto: 'M13 5h7v14h-7M4 12h10M10.5 8.5L14 12l-3.5 3.5',
  // A card opened large: four corners pointing out.
  enlarge: 'M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5',
  // The favourite mark: drawn open, filled by the caller (fill="currentColor") when on.
  star: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z',
  info: 'M20.5 12a8.5 8.5 0 1 1-17 0 8.5 8.5 0 0 1 17 0zM12 11v5M12 8h.01',
  search: 'M4.5 11a6.5 6.5 0 1 0 13 0 6.5 6.5 0 1 0-13 0zM16 16l4 4',
  warn: 'M12 4l9 16H3zM12 10v4M12 17h.01',
  // The alert bell: a card's way to its alerts, and the admin list's icon.
  bell: 'M6 16v-4.5a6 6 0 0 1 12 0V16l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  send: 'M4 12l16-7-6 16-3-7z',
  // Card types and the text editor's tools.
  kpi: 'M3 9h10M3 14h6M15 16l3-5.5 3 5.5z',
  line: 'M3 17l5-6 4 3 8-8',
  bars: 'M4 6h9M4 12h15M4 18h6',
  text: 'M4 6h16M4 10h16M4 14h10M4 18h13',
  heading: 'M6 4v8M14 4v8M6 8h8M4 16h16M4 20h11',
  inlineHeading: 'M6 5v14M15 5v14M6 12h9M18.5 11.5l1.8-1.2V19',
  bold: 'M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z',
  italic: 'M11 5h7M6 19h7M14.5 5l-5 14',
  bulletList: 'M10 6h10M10 12h10M10 18h10M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  numberList: 'M10 6h10M10 12h10M10 18h10M4 4.5l1.5-.5v5M3.6 14.2c.3-.8 2.4-.9 2.4.3 0 1-2.4 1.8-2.4 3.5h2.5',
} as const;

export type IconName = keyof typeof PATHS;

interface IconProps extends SVGProps<SVGSVGElement> {
  name: IconName;
  /** Side in pixels; 18 by default, 16 in card actions and tree rows, 14 for inline marks. */
  size?: number;
}

export function Icon({ name, size = 18, className = '', ...props }: IconProps) {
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
