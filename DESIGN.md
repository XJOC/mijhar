---
name: مِجهَر (Mijhar)
description: Read-only dashboards and a table explorer over your own MySQL, built as an Arabic-first working console for numbers.
colors:
  bg: "#101216"
  panel: "#16191e"
  panel-2: "#1c2026"
  seam: "#262a31"
  seam-strong: "#343943"
  ink: "#e8eaed"
  ink-2: "#b9bfc8"
  muted: "#8d949e"
  accent: "#4cb5d5"
  accent-text: "#6cc6e2"
  on-accent: "#08161b"
  up: "#6cc48a"
  down: "#f08a7c"
  warn: "#e3b341"
  prev: "#6b727d"
  grid: "#21252c"
  skel: "#22262d"
  syntax-keyword: "#6cc6e2"
  syntax-param: "#e3b341"
  syntax-function: "#c8a2f0"
  syntax-comment: "#858c96"
  light-bg: "#f3f4f6"
  light-panel: "#ffffff"
  light-panel-2: "#f6f7f9"
  light-seam: "#e2e5e9"
  light-seam-strong: "#cfd4da"
  light-ink: "#15181d"
  light-ink-2: "#3a414b"
  light-muted: "#5f6672"
  light-accent: "#0e7799"
  light-accent-text: "#0b6f8f"
  light-on-accent: "#ffffff"
  light-up: "#1c7a45"
  light-down: "#c0392b"
  light-warn: "#946200"
  light-prev: "#878e98"
  light-grid: "#eceef1"
  light-skel: "#eceef1"
  light-syntax-keyword: "#0b6f8f"
  light-syntax-param: "#946200"
  light-syntax-function: "#7b4bb3"
  light-syntax-comment: "#646b76"
typography:
  headline:
    fontFamily: "Alyamama, IBM Plex Sans Arabic, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 600
    lineHeight: 1.35
  title:
    fontFamily: "Alyamama, IBM Plex Sans Arabic, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 600
    lineHeight: 1.6
  title-card:
    fontFamily: "Alyamama, IBM Plex Sans Arabic, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 600
    lineHeight: 1.6
  body:
    fontFamily: "Alyamama, IBM Plex Sans Arabic, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.6
  control:
    fontFamily: "Alyamama, IBM Plex Sans Arabic, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 500
    lineHeight: 1.6
  label:
    fontFamily: "Alyamama, IBM Plex Sans Arabic, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.6
  label-small:
    fontFamily: "Alyamama, IBM Plex Sans Arabic, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.6
  figure-kpi:
    fontFamily: "JetBrains Mono, Alyamama Mono Fallback, ui-monospace, monospace"
    fontSize: "26px"
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: "-0.02em"
    fontFeature: "\"tnum\" 1"
  figure:
    fontFamily: "JetBrains Mono, Alyamama Mono Fallback, ui-monospace, monospace"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.6
    fontFeature: "\"tnum\" 1"
  code:
    fontFamily: "JetBrains Mono, Alyamama Mono Fallback, ui-monospace, monospace"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.75
  mono-small:
    fontFamily: "JetBrains Mono, Alyamama Mono Fallback, ui-monospace, monospace"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.6
rounded:
  hair: "2px"
  sm: "4px"
  md: "6px"
  sheet: "10px"
  full: "9999px"
spacing:
  2xs: "4px"
  xs: "6px"
  sm: "8px"
  md: "12px"
  cell: "14px"
  lg: "16px"
  section: "18px"
  xl: "24px"
components:
  button-secondary:
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "0 11px"
    height: "32px"
    typography: "{typography.control}"
  button-secondary-hover:
    backgroundColor: "{colors.panel-2}"
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.sm}"
    padding: "0 11px"
    height: "32px"
    typography: "{typography.control}"
  button-danger:
    textColor: "{colors.down}"
    rounded: "{rounded.sm}"
    padding: "0 11px"
    height: "32px"
    typography: "{typography.control}"
  button-icon:
    textColor: "{colors.ink-2}"
    rounded: "{rounded.sm}"
    size: "32px"
  button-icon-hover:
    backgroundColor: "{colors.panel-2}"
  card-action:
    textColor: "{colors.muted}"
    rounded: "{rounded.sm}"
    size: "26px"
  card-cell:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    padding: "12px 14px 14px"
  board:
    backgroundColor: "{colors.seam}"
    rounded: "{rounded.md}"
  segmented:
    backgroundColor: "{colors.panel}"
    rounded: "{rounded.md}"
    padding: "3px"
  segmented-option:
    textColor: "{colors.muted}"
    rounded: "{rounded.sm}"
    padding: "0 11px"
    height: "28px"
  segmented-option-active:
    backgroundColor: "{colors.panel-2}"
    textColor: "{colors.ink}"
  filter-select:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "0 11px 0 9px"
    height: "36px"
    typography: "{typography.control}"
  search-trigger:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.muted}"
    rounded: "{rounded.sm}"
    padding: "0 10px 0 6px"
    height: "32px"
  nav-item:
    textColor: "{colors.ink-2}"
    rounded: "{rounded.sm}"
    padding: "0 10px"
    height: "32px"
  nav-item-active:
    backgroundColor: "{colors.panel-2}"
    textColor: "{colors.ink}"
  sql-block:
    backgroundColor: "{colors.bg}"
    textColor: "{colors.ink}"
    typography: "{typography.code}"
    rounded: "{rounded.md}"
    padding: "10px 0"
  tooltip:
    backgroundColor: "{colors.panel-2}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "9px 11px"
  table-header:
    textColor: "{colors.muted}"
    typography: "{typography.label}"
    padding: "8px 14px"
  table-cell:
    textColor: "{colors.ink}"
    padding: "10px 14px"
  tag:
    textColor: "{colors.muted}"
    typography: "{typography.label-small}"
    rounded: "{rounded.sm}"
    padding: "0 8px"
    height: "22px"
  skeleton-bar:
    backgroundColor: "{colors.skel}"
    rounded: "{rounded.sm}"
    height: "12px"
---

# Design System: مِجهَر (Mijhar)

## Overview

**Creative North Star: "The Working Console"**

Mijhar looks like an instrument panel for numbers. Panels tile the screen edge to edge and are separated by one-pixel seams. There are no floating cards, no drop shadows, and no hero number. The ground is graphite, and each panel sits one lightness step above it. The screen has two working columns: a start-side tree of sections and folders, and a centre board of seamed cells. An admin sees the same clean board as a viewer, and opens a card's editor from the card itself.

**The Editor-Only SQL Rule.** SQL and filter syntax such as `{{city}}` appear only inside the two editors an admin opens: the card editor, and the dashboard editor's filter settings (each filter's SQL name and hint, and its values query). Dashboards, filter chips, value lists and their states, card states, other admin screens, and messages never show them, not even to an admin. Machine error codes such as `query_timeout` appear nowhere in the interface, the editors included: each code has its own Arabic sentence, and the code stays in the server log (owner, PROJECT_PLAN 2.12).

The page is dense but calm. Text is small (13 to 15px), weights stay between 400 and 600, and colour is spent on meaning: one working accent for selection, links, and the primary series, and syntax-derived state colours (green up, coral down, amber pending). The interface face is Alyamama, with IBM Plex Sans Arabic as its fallback. Figures, SQL, and measurements are set in a monospace face with tabular numerals, so the eye can compare values down a column. Arabic is the native language of the interface. The layout is right-to-left through logical properties, and code, SQL, and chart time axes run left to right inside their own LTR wrappers.

Dark is the default theme. The light theme is its own palette with every value tuned for contrast on a pale ground. It is not an inversion of the dark one. Each organization can replace the accent, so the accent is three tokens per theme (fill, text, on-accent), and every one must pass WCAG AA.

**Key Characteristics:**
- Graphite ground, panels one step up, one-pixel seams, no shadows.
- One replaceable working accent; state colours borrowed from syntax highlighting.
- Alyamama for the interface (IBM Plex Sans Arabic as fallback, sizes scaled by a per-face factor), JetBrains Mono for every figure, SQL line, and measurement.
- SQL lives in the two editors only (the card editor and the filter settings); the board reads the same for admins and viewers.
- Every card renders four states: skeleton, empty that teaches, error with retry, data.

## Colors

A graphite neutral ramp carries the structure; one cyan accent and three syntax-derived state colours carry all of the meaning.

Token keys without a prefix are the dark (default) theme. Keys prefixed `light-` are the light theme values for the same role: `light-panel` replaces `panel` when the light theme is active. When exported to the Tailwind v4 `@theme` block, each role becomes one `--color-<role>` variable (for example `--color-panel`). The dark values are the defaults, and a `[data-theme="light"]` block reassigns the same variables to the `light-` values. Components always use the role name and never the `light-` key.

### Primary
- **Console Cyan** (accent / light-accent): the fill for the primary button, the bar-chart bars, the primary line series, the crosshair dot, the selected-tile ring, the active-tab underline, and the focus outline. This is the white-label slot: an organization replaces it, and the default identity ships with cyan. A single-series chart and the bar list use the accent. Settled by the owner (PROJECT_PLAN 2.8): charts with more than one series use the fixed Chart Palette below, and after v1 a client may choose whether single-series charts follow its brand accent or the fixed palette.

**Chart Palette** (series order fixed, never cycled; validated with the dataviz palette checker on these surfaces: lightness band, chroma floor, colour-blind separation, normal-vision floor, 3:1 contrast, all pass):

| Slot | Dark (on #16191e) | Light (on #ffffff) |
| --- | --- | --- |
| 1 cyan | #3fa9c9 | #0479a3 |
| 2 orange | #dd7b2e | #c95f14 |
| 3 blue | #7b93f0 | #3f5fd6 |
| 4 amber | #c49117 | #a77800 |
| 5 rose | #e2689a | #c2336f |

A sixth series and beyond fold into one "أخرى" series in the prev grey. A comparison series (previous period) always takes prev, not a slot. Legends name every series when there are two or more.

**Numbers:** thousands separators on every displayed number (KPI, axes, tooltips, tables, explorer), keeping DECIMAL digits as returned; identifier columns (`id`, `*_id`, primary and foreign keys in the explorer) stay raw. Amount columns chosen in `visual_config.money` carry the official Saudi riyal symbol (SAMA, 2025) drawn as an embedded SVG sized to the figure's cap height, in the figure's colour, placed per SAMA's usage guide, with "ريال سعودي" as its accessible name. CSV exports stay raw.
- **Cyan Ink** (accent-text / light-accent-text): the accent when it is text or a small icon on a panel: links, the active nav icon, the brand monogram. In dark it is a lighter tint of the fill, and in light a darker one, so it passes AA as text on both grounds.
- **On-Accent** (on-accent / light-on-accent): text and icons on an accent fill. The default identity fixes it in tokens (`#08161b` on the dark accent, white on the light one). When a client accent arrives with the identity settings after v1, it is computed from the fill's luminance (dark text `#0b0d10` when the fill's relative luminance is above 0.18, otherwise white). A client accent must give at least 4.5:1 with its on-accent colour.
- **Accent Wash** (derived, `color-mix(in oklab, accent 15%, transparent)`): the active folder item, and the monogram tile. Text selection uses the same mix at 35%. These washes are derived from the accent and are not separate tokens.

### Secondary
- **Rise Green** (up / light-up): positive deltas and the "مكتمل" status dot.
- **Coral Fall** (down / light-down): negative deltas, the "ملغى" status dot, and the destructive button.
- **Pending Amber** (warn / light-warn): in-progress status such as "قيد الشحن".

### Tertiary
- **Previous-Period Grey** (prev / light-prev): the comparison series in line charts and its legend swatch. It is a quiet grey, so the current period reads first, yet it keeps the 3:1 minimum for meaningful graphics: 3.6:1 on the dark panel and 3.3:1 on the light panel.
- **Syntax set** (syntax-keyword, syntax-param, syntax-function, syntax-comment, each with a `light-` value): SQL keywords, `{{parameters}}`, function names, and `[[optional]]` brackets and line numbers. The keyword colour is the default accent text, and the parameter colour is the pending amber, so code and data share one colour language. These colours are fixed. They do not follow a client accent.

### Neutral
- **Graphite Ground** (bg): the app background, the top bar, the sidebar, and the inside of the SQL block.
- **Panel** (panel): board cells, the editor's settings column, the search field, and filter controls.
- **Raised Panel** (panel-2): hover fills, the pressed segment, the active nav item, tooltips, and the result-table header.
- **Seam** (seam): every one-pixel divider and control border, and the 1px gaps between board cells.
- **Strong Seam** (seam-strong): borders of secondary buttons, tooltips, and the sheet; the chart crosshair and the chart baseline.
- **Ink / Ink 2 / Muted** (ink, ink-2, muted): primary text; secondary text (legends, nav items, values in tables); metadata, units, captions, and axis labels. Muted passes AA as text (5.3:1 or better on every panel in both themes).
- **Grid** (grid): chart gridlines and the row rules inside tables.
- **Skeleton** (skel): loading bars.

### Named Rules
**The One Working Accent Rule.** The accent marks only selection, links, focus, the primary action, and the primary data series. It is never a decorative fill, a background band, or a status colour.

**The Three-Token Accent Rule.** The accent is never one value. Each theme carries a fill, a text variant, and an on-accent colour, and a client-chosen accent is accepted only when all three pass WCAG AA in both themes.

**The Syntax State Rule.** State is told by the colours of syntax highlighting: green for up, coral for down, amber for pending. Each state colour is always paired with a glyph or a label (a triangle and a signed percentage, or a dot and a word), and never colour alone.

## Typography

**UI Font:** Alyamama, from Google Fonts, for Arabic script only, 400/500/600 used. Latin letters, digits, and Latin punctuation in interface text use the Latin of IBM Plex Sans Arabic, bundled at 400/500/600 (then system-ui, sans-serif)
**Figures, SQL and measurements:** JetBrains Mono (with ui-monospace, monospace). Arabic letters inside mono text (an Arabic column alias in a result header, an Arabic string in SQL) fall back to Alyamama at its optical size, never to a system face

**Character:** Alyamama, the owner's chosen face, sets the Arabic interface text. Its Latin reads as a serif beside the console's sans and mono, so Latin runs in interface text (column and table names, "CSV", initials, Latin user names) use the Latin of IBM Plex Sans Arabic, the stack's named fallback. JetBrains Mono makes every figure a tabular, column-aligned value. Together they make the screen read like a well-set console, not like marketing copy.

### Hierarchy
The UI sizes below are nominal. Every UI font-size renders as `calc(<nominal> * var(--fs))` (see the Optical Size Rule); the monospace sizes are not scaled.

- **Headline** (600, 22px, 1.35, balanced wrapping): the dashboard title. This is the largest Arabic text on the screen.
- **Title** (600, 16px): panel and sheet headings.
- **Card title** (600, 14px, one line with ellipsis): card headings. KPI card titles drop to 500 in ink-2, so the figure leads the card.
- **Body** (400, 15px, 1.6): the base size and line height for running text.
- **Control** (500, 14px): buttons, filters, segmented options, nav items, and table body text (400).
- **Label** (400, 13px, muted): breadcrumbs, descriptions, captions, freshness ("حُدّث قبل 3 دقائق"), legends, units, and table headers (500).
- **KPI figure** (JetBrains Mono 500, 26px, 1.2, -0.02em; 22px on phones): the KPI value, followed by its unit ("ر.س") in the 13px muted label style.
- **Figure** (JetBrains Mono 400, 13px): deltas (500), bar values, table numbers, meta values, and the result preview.
- **Code** (JetBrains Mono 400, 13px, 1.75): the SQL block.
- **Label small** (400, 12px, muted): chart axis labels and the sample-data tag.
- **Mono small** (JetBrains Mono 12px): counts in the tree, keyboard hints (⌘K), and the result-preview header (500).

### Named Rules
**The Optical Size Rule.** Alyamama renders small for its nominal size, so every UI font-size is multiplied by a per-face factor, `--fs`: 1.1 for Alyamama, 1 for IBM Plex Sans Arabic (the default when no face sets it). The factor is set on the element that names the UI face, next to `--font-ui`, and a future face change sets its own factor there. JetBrains Mono sizes are never scaled. The bundled Latin of IBM Plex Sans Arabic sits inside Alyamama's scaled sizes, so its `@font-face` carries `size-adjust` (about 91%, tuned by eye against the Arabic beside it) to keep Latin from growing with the factor. In the Tailwind v4 `@theme` export, the `--text-*` sizes carry the `calc(<size> * var(--fs))` form.

**The No-Tracking-on-Arabic Rule.** Arabic text never takes letter-spacing. The only tracked text in the system is the monospace KPI figure (-0.02em), which is Latin digits.

**The Mono Figures Rule.** Every number a person compares (values, deltas, counts, IDs, times, durations) is set in JetBrains Mono with tabular numerals (`font-feature-settings: "tnum" 1`; the body also sets `font-variant-numeric: tabular-nums`). Figures use Western digits with comma grouping (1,284,500), and Arabic labels and units sit beside them.

## Layout

The app is a two-column grid: a 240px start-side tree and the board, under a 48px top bar. Each region scrolls on its own. Every placement uses logical properties: the tree sits at inline-start, and dividers use `border-inline-start` and `border-inline-end`. Left and right are never used.

The board is a 4-column grid of cells, with a 1px gap that shows the seam colour behind it. The whole board has one 1px seam border and a 6px outer radius. Cards take 1, 3, or 4 columns: KPI cells take 1, a line chart takes 3 beside a 1-column bar card, and a table takes the full width.

Each dashboard picks one of two board layouts (the `layout` field, PROJECT_PLAN 2.7):

- **Seamed** (default): the board described above. Cells touch, and the seam colour shows through the 1px gaps.
- **Spaced**: a 12px gap, no board background or outer border, and each cell carries its own 1px seam border and 6px radius. Still no shadows.

Card size comes from the editor, never from dragging (dragging is planned for the second release). `width` spans 1 to 4 columns. `height` spans 1 to 3 rows of a fixed row unit, so cards in one row line up: 1 row suits a KPI, 2 rows a chart, 3 rows a long table. The row unit is 174px, the KPI cell height in the reference comp, where a narrow KPI's comparison sits on a line of its own; a 2-row chart is then 349px, as in the comp. Content taller than its card scrolls inside the card. On phones the board has 2 columns and keeps the same row unit.

The spacing rhythm is small and even: 4, 6, 8, 12, 14, 16, 18, and 24px. Cells have 12px top padding and 14px on the other sides. The main area has 18px top padding and 24px on the other sides. The filter bar sits 18px below the title row and 14px above the board. Control heights are 32px (buttons, search, nav items), 36px (filters), 28px (segmented options), and 26px (card actions).

Responsive behaviour:
- **1240px and below:** the tree narrows to 228px.
- **760px and below:** the page scrolls as one document. The top bar becomes sticky at 52px, the tree becomes an inline-start drawer (up to 300px wide or 86vw), and search collapses to a 36px icon. The segmented period control spans the full width. The board drops to 2 columns, so KPIs sit two per row and charts and tables span both. Legends and freshness are hidden, and the KPI figure drops to 22px.

Direction: the page is RTL. The SQL block, result previews, keyboard hints, and the chart area (plot, x axis, and y axis order) are wrapped in `direction: ltr`, so time runs left to right. Tooltips and y-axis labels inside the chart switch back to RTL for their Arabic text.

## Elevation & Depth

The system is flat. Depth comes from tone, not from shadow: the graphite ground, the panel one step up, and the raised panel for hover and pressed states. Separation comes from one-pixel seams. The only `box-shadow` uses are 1px inset rings that mark state (the selected cell's accent ring and the pressed segment's strong-seam ring) and a 2px panel-coloured halo around the chart crosshair dot. The bottom sheet and drawer separate from the page with a strong-seam border and a scrim, not a shadow.

### Named Rules
**The Seam-Not-Shadow Rule.** Surfaces never float. Two regions are separated by a 1px seam or by one tonal step, never by a drop shadow.

**The Inset Selection Rule.** Selection draws inside the element (`box-shadow: inset 0 0 0 1px accent`), so a selected tile or option never changes size or overlaps its neighbours.

## Shapes

Corners are small and practical: 4px for controls, buttons, nav items, skeleton bars, and the monogram tile; 6px for groups and containers (the board, the segmented control, filters, tooltips, the SQL block, and the result table); 10px only for the top corners of the bottom sheet. Bars in bar charts are square at the baseline and rounded 3px at the value end (`border-start-end-radius` and `border-end-end-radius`). Legend swatches and the grab handle are 2px pills. Avatars and status dots are full circles. Inside the board, cells have no radius; only the board's outer edge is rounded.

Icons are 16px line icons drawn inline as SVG (1.75 stroke, round caps and joins, `currentColor`). Card actions use 15px icons, and inline chevrons 12 to 14px.

## Components

### Buttons
Quiet and outlined: a button is a seam-bordered label until it is the one primary action.
- **Shape:** gently squared (4px), 32px tall, 11px inline padding, 7px gap to the icon.
- **Secondary (default):** transparent, with a 1px strong-seam border and ink text. Hover fills with the raised panel.
- **Primary:** the accent fill and border with on-accent text. Hover mixes 14% ink into the accent (`color-mix(in oklab, accent 86%, ink)`). One per region at most; in the editor it is "تشغيل" or "حفظ البطاقة", never both.
- **Danger:** a dashed border in coral at 60%, with coral text. Hover turns the border solid and adds a 12% coral wash. It always sits apart from the other actions, next to a line that says what deletion touches.
- **Icon button:** 32px square, ink-2 icon, raised-panel hover. Each icon button has an Arabic `aria-label`.
- **Focus:** every interactive element uses a 2px accent outline with a 2px offset.
- **Transitions:** background and border colour over 150ms with the standard ease.

### Segmented control (period)
- **Style:** a 6px panel tray with a 1px seam border and 3px padding, holding 28px options in muted text.
- **State:** the pressed option (`aria-pressed="true"`) takes the raised panel, ink text, weight 500, and an inset 1px strong-seam ring. On phones the tray spans the full width and its options share the space equally.

### Filter select
- **Style:** a 36px panel chip with a 6px radius and a 1px seam border. The muted field name comes first and the current value second ("المدينة كل المدن"), followed by a muted chevron at the end. On phones, filters stretch to share a row.

### Filter value list
A filter whose values come from a query opens a panel of values under its chip. The list is asked for only when a viewer opens the filter, never when the dashboard opens. A filter with a fixed list keeps its checklist or select, and a filter without a list stays a typed field.

- **Chip:** the Filter select chip, unchanged: the muted name, then the value, then a muted chevron. The chip is 36px tall and at most 320px wide, and the value is cut with an ellipsis.
  - No value: "الكل".
  - One value: its label.
  - Two values: both labels joined by "و" ("الرياض والخبر").
  - Three or more: a count with its Arabic count word ("3 قيم").
  - A value shows as the link carries it until the list has been opened once, because the labels come with the list. A bare ID shows in mono.
  - The open chip takes the accent border.
- **Panel:**
  - It sits 6px under its chip, aligned to the chip's inline-start edge, and moves inward when it would cross the filter bar's end.
  - It uses the panel colour with a strong-seam border and a 6px radius, and no shadow.
  - Its height is at most `min(500px, 100vh − 170px)`, and only the list scrolls.
  - It is a non-modal dialog. Esc, "إلغاء", or a click outside closes it without applying, and focus returns to the chip. ArrowDown on the chip opens it.
- **Multiple choice** (560px wide):
  - *Search:* a 38px field on the ground colour, focused when the panel opens.
  - *List:* at inline-start. 36px rows, each with a 16px checkbox drawn in the system's colours: a strong-seam box, and when checked, the accent fill with an on-accent check.
  - *Chosen pane:* 200px at inline-end, behind a seam, on the panel mixed 40% toward the ground. Its heading is "المختارة" with a mono count. Each chosen value is a 32px row with a 26px "إزالة" button. "مسح الاختيار" is a link below the rows. With nothing chosen, the pane says what the cards show.
  - Ticking a row changes only the panel's draft. The list keeps its order, so rows never jump under the pointer.
  - *Footer:* the list's size and when it was fetched at start, then "إلغاء" and "تطبيق" at end. "تطبيق" is primary and enabled only when the draft differs from the applied values. While the draft differs, a line under the chosen pane's heading counts the changes ("تغييران لم يُطبّقا"), on desktop and phone alike.
- **Single choice** (360px): the same search and list without checkboxes.
  - The first row is "الكل".
  - The checked row takes the accent wash and an accent-text check at its inline-end, as the period presets do.
  - A pick applies at once and closes the panel, as a period preset does.
- **Short list** (8 values or fewer): no search field, 260px wide for a single choice. The checked row takes the keyboard when the panel opens.
- **Search:**
  - The search uses the folding of ⌘K search: tashkeel and tatweel are dropped, the hamza forms of alef become ا, ة becomes ه, and ى becomes ي. A leading "ال" on a query word longer than 3 letters is ignored.
  - Matches rank name start first, then word start, then anywhere, in the list's order inside each rank. Every word of the query must match.
  - Matched letters are ink at 600. Weight marks a match, not colour.
  - No match: "لا قيمة باسم «…»." and a line that says how matching works.
- **Keyboard:**
  - The search field is a combobox over a listbox (`aria-multiselectable` for multiple choice), with `aria-activedescendant`. A short list has no search, so its listbox takes the keyboard itself.
  - No row is active until the person types or presses an arrow. Typing makes the first match active.
  - Enter toggles the active row (multiple) or picks it (single). It never submits the filter bar.
  - The active row takes the raised panel and the inset 1px accent ring.
- **Long lists:**
  - The list holds at most 1,000 values: the server stops reading at 1,000 rows or 256 KB.
  - The panel draws at most the first 100 rows of the current search. A muted line under them says "تظهر أول 100 من 1,000. اكتب جزءاً من الاسم لتصل إلى البقية.".
  - While a search is typed, the footer counts the matches before the size ("2 من 38 قيمة").
  - When the query returned more than 1,000 values, the footer says "أول 1,000 قيمة". A search with no match among them adds "في أول 1,000 قيمة".
  - A **one-column** list cut at 1,000 then offers "استعمال «…» كما كتبته", which applies the typed text as the value, because a one-column list sends what it shows. Enter does the same when nothing matches.
  - A **two-column** list cut at 1,000 never offers it: the typed name is not the ID the cards expect. Its no-match note says the search cannot reach past the cut and asks the viewer to have the dashboard's admin narrow the source.
- **Value and label:**
  - The browser reads the reply of the values route, which has the shape of a card run: the first column is the value and the second, when there is one, is the label. It drops NULL values, repeats (the first row wins) and blank values.
  - A one-column result shows each value and sends it as it is.
  - A two-column result sends the first column and shows the second (the city ID and its name).
  - A result with any other number of columns shows one Arabic sentence that says what the query must return, in the list and in the editor's preview.
  - The link and the cards carry the sent value, so a shared link survives a renamed city.
  - The chosen values keep the list's order, so the link does not depend on click order.
- **Freshness:** the footer reads the list's size, then when the browser fetched it ("38 قيمة، جُلبت 09:10:00"), with the time in LTR mono. There is no refresh button: the list comes from the same cache as the cards, so a viewer sees a fresh one on the next open after it lapses.
- **States** of the list itself. These are separate from the cards' states.
  - *Loading:* six skeleton rows (with skeleton boxes for multiple choice). The search field is disabled and reads "جارٍ تحميل القائمة".
  - *Empty:* "قائمة «المدينة» فارغة الآن." with one line on what the cards show. An admin also gets "فتح إعداد الفلتر". A viewer reads that the cards show all values, and that the dashboard's admin can check the source.
  - *Error:* "تعذّر تحميل قائمة «المدينة»." with the cause in one Arabic sentence and "إعادة المحاولة" when a retry can help. An admin also gets "فتح إعداد الفلتر". There is no machine code and no SQL. The cards keep running with the applied values.
  - *A value in the link that the list no longer has:*
    - The cards still run with it, so the link shows what its sender saw.
    - Once the list has been opened, the chip adds a warn triangle with an Arabic label.
    - A line under the filter bar names the value in mono and says it is no longer in the list, with "إزالتها من الفلتر".
    - In the chosen pane, the value shows as it is, with "ليست في القائمة الآن" in warn under it.
    - The warn colour is always paired with the triangle or the words (the Syntax State Rule).
    - A list cut at 1,000 does not raise this state: the value may sit past the cut.
- **Applying:** applying a list updates the link and runs again every card that uses the filter. Each card shows its skeleton meanwhile. A list filter applies from its own panel, together with any typed value waiting in the bar. The bar's "تطبيق" stays for the other filters and is absent when every filter is a list.
- **Phone (760px and below):**
  - The chips share rows two by two.
  - The panel is a bottom sheet 86vh tall over the scrim, with a grab handle, a 16px title row with a 40px close button, and a 44px search field.
  - Rows are 48px.
  - The chosen pane becomes a wrap of outlined tokens above the footer, with the pending-change line above the tokens.
  - The footer wraps: the size and time first, then "إلغاء" and a full-width "تطبيق", 44px tall.

### Cards / Containers (board cells)
- **Corner Style:** none inside the board; the board has a 6px outer radius.
- **Background:** panel; hover mixes 30% of the raised panel into it.
- **Shadow Strategy:** none (see Elevation & Depth).
- **Border:** the 1px seam that the board's gap shows.
- **Internal Padding:** 12px top, 14px elsewhere. Tables bleed to the cell edges.
- **Header:** the card title, then muted freshness metadata, then the card actions at inline-end as 26px icon buttons: for an admin "تعديل البطاقة" (it opens the card editor), then refresh and CSV; a viewer gets refresh and CSV. On KPI and bar cells the actions fade in on hover or focus-within. On devices without hover, and at 760px and below, the actions collapse into one always-visible 26px "⋯" button (`aria-label` "إجراءات البطاقة", hit area 40px) that opens a menu with the same actions in the same order, one 44px row each with its icon and label, so the title keeps the cell's width (owner, PROJECT_PLAN 2.9).
- **Four states:** every cell renders one of four states. *Loading* shows pulsing 12px skeleton bars that follow the card's shape (a 24px bar for a KPI value, a 170px block for a chart, and label-plus-bar rows at the bar list's 56px column and 16px bar height). *Empty* explains why and offers the next step ("لا توجد نتائج لهذه الفلاتر. جرّب فترة أطول أو مدينة أخرى." with "مسح الفلاتر" and "آخر 90 يوماً"). *Error* states the cause in one Arabic sentence and offers "إعادة المحاولة"; an admin also gets "فتح في المحرر". It shows no machine code (the Editor-Only SQL Rule). *Data* shows the content. Non-KPI cells hold a 290px minimum height in the first three states, so the board does not jump.

### KPI cell
The card title is in ink-2 at weight 500. Below it come the mono figure and its unit, then a delta line: a filled triangle and a signed percentage in mono 500 coloured up or down (in an LTR span, using a true minus "−"), followed by "مقابل" and the previous value. A muted freshness line closes the cell. The comparison is never hidden: in a narrow cell, "مقابل" and the previous value wrap to a line of their own.

### Line chart
The current period is a 2px accent line and the previous period a 1.5px prev line, both with non-scaling strokes. Gridlines use the grid colour, and the baseline uses the strong seam. A legend sits above the chart. Hovering shows a 1px strong-seam crosshair, a 9px accent dot, and a tooltip (raised panel, strong-seam border, 6px radius) with the date and both values in mono. The tooltip flips to the other side of the crosshair past 55% of the width. Y-axis labels use abbreviated Arabic units ("45 ألف").

### Chart axes
In every Chart.js chart (line, area, and vertical bars), x-axis labels stay horizontal and are never rotated. Labels that would overlap are skipped evenly. A category label wider than its slot is cut at its end with an ellipsis, and the tooltip shows it whole (owner, PROJECT_PLAN 2.9). Dates on the axis and in the tooltip are written in Arabic with Western digits, as in the reference comp: the day and the Gregorian month name ("6 نوفمبر"), the year added only when the chart spans more than one year, a month-only value as "نوفمبر 2026", and the time kept after the date when the value carries one. Tables, previews, and CSV keep dates as returned. The value axis carries at most 6 labels, at round steps, so a narrow range never stacks a label on every gridline. All labels on one value axis share one unit, chosen from the largest label: plain numbers with thousands separators below 10,000 ("1,000" and "800", never "1 ألف" over "800"), "ألف" from 10,000, "مليون" from a million, "مليار" from a billion. A chart card one row tall (height صغير) hides its legend and keeps at most 3 value labels, so the plot and the x-axis labels fit without clipping.

### Bar list
Each horizontal bar row has a 56px label column, a 16px accent bar, and the value in mono at the bar's end. In a cell narrower than 320px each row stacks instead: the label at start and the value at end on one line, then the bar across the full width at 8px, so a long amount never squeezes the bar to a sliver. The loading skeleton takes the same stacked shape in a narrow cell. A footer below a seam line carries the total and freshness.

### Data table
- **Header:** 13px muted text, weight 500, a seam bottom rule, aligned to start; a numeric column's header aligns to end, over its values, in every table (card, explorer, and previews). Sortable headers are ink-2 buttons with a chevron.
- **Rows:** 14px text with 10px by 14px padding and grid-colour rules. Hover fills with the raised panel. Numeric columns are mono and end-aligned, and IDs and times are muted mono. Date-times show as MySQL prints them, with a space between date and time instead of ISO's "T"; CSV keeps the value as returned. A foreign-key value is a link that underlines on hover. Status is a 7px dot plus a word.

### SQL block
Only the card editor and the dashboard editor's filter source show it. The SQL block uses the graphite ground inside a 6px seam-bordered frame. It is always LTR, 13px mono with 1.75 line height, has muted line numbers in a 30px gutter, and scrolls horizontally instead of wrapping. It uses the syntax token set.

### Navigation
- **Top bar:** 48px tall on the ground with a seam bottom rule. It carries the brand mark (a magnifier with an accent pupil) and the wordmark, the project switcher (a 22px monogram tile in an accent wash), a centred search trigger (a panel field showing a ⌘K hint), "جديد", and the avatar.
- **Tree:** a 32px item height and 4px radius, with ink-2 text that turns ink on hover over the raised panel. The current section takes the raised panel, ink text, weight 500, and an accent-text icon. The current dashboard inside a folder takes the accent wash. Folder counts are mono small at inline-end. A group label such as "المجلدات" is 13px muted. The tree's foot carries the "بواسطة مجهر" credit in 13px muted, pushed to the bottom of the column.

### Sample-data tag
A 22px outlined tag (strong-seam border, 4px radius, 8px inline padding, label-small muted text) beside the page title reads "بيانات تجريبية" whenever the board shows demonstration data. The page foot repeats it in words ("البيانات المعروضة تجريبية") at inline-start, with the "بواسطة مجهر" credit at inline-end. The credit appears in both the sidebar foot and the page foot, and a white-label build keeps it.
- **Mobile:** a menu button opens the tree as a drawer behind the scrim, and the drawer has its own close button.

### Card editor
The owner approved this screen in `docs/design/editor-comp.html`. It is a workbench, not a long form.
- **Focus:** above 760px the screen has no tree column, so the workbench takes the full width beside nothing but the top bar; the breadcrumb is the way back. On phones the menu button still opens the tree drawer.
- **Header:** a breadcrumb back to the dashboard. The card title is an inline-editable 22px headline, with a dashed seam underline on hover and an accent underline on focus. At inline-end sit the status note, "إلغاء", and "حفظ البطاقة".
- **Settings column:** 320px on the panel at inline-start, 280px at 1240px and below. Seams separate its groups, and each group has a 13px ink-2 heading:
  - *نوع العرض:* a 3 by 2 grid of 50px tiles, each a drawn icon over its label. The selected tile takes the accent wash and an inset accent ring.
  - *الأعمدة:* an x-axis select, then the value checklist, then the amount checklist with its riyal hint. A pie takes labels and one value. KPI and table show their one-line rule instead of axes. Before the first run, the group says to run the query first.
  - *الحجم في اللوحة:* width 1 to 4, and height صغير, متوسط, كبير, both as segmented controls.
  - *قيم الفلاتر للمعاينة:* the 36px filter chips, marked as not saved.
- **SQL editor:** the SQL block, 252px tall and resizable vertically. The run bar has the label at start. At end it shows the last run time and row count, then "تشغيل" with its shortcut: ⌘↵ on Apple and Ctrl ↵ elsewhere, in an LTR kbd. The filter-syntax hint sits under the block. A failed run replaces the hint with the cause in coral and, when the token is known, puts a wavy coral underline under it.
- **Preview:** two tabs, "البطاقة" and "الصفوف" with a row count.
  - The card renders at its true board proportion inside a ghost of its dashboard row. The row unit scales with the column width: 174px at a 287px column.
  - The cards that share its row render as dimmed ghost cells: their titles and two faint placeholder bars, never their data.
  - Segmented controls and inputs inside the settings column sit on the ground colour, with 13px labels, so they read against the panel.
  - A line above names the size and the neighbours ("في اللوحة: 3 من 4 أعمدة وصفان، بجانب ...").
  - The header tools render inert and follow the board's rule for each type.
- **One primary at a time:**
  - "تشغيل" is primary while the SQL is newer than the last run, before the first run, and after a failed run. Otherwise "حفظ البطاقة" is primary whenever there are unsaved changes.
  - Save is never silently blocked. It is disabled only while the title or the SQL is empty, and the note says why.
  - While the SQL is stale, the preview stamp turns warn ("معاينة 09:14، قبل آخر تعديل") and the card body dims to 50%.
- **Phone (760px and below):** one column, in this order:
  1. the preview tabs and the card, with a run button beside the size line
  2. the settings
  3. the SQL, folded behind "عرض الاستعلام" or "إخفاء الاستعلام" with its line count

  Cancel, Save, and the note sit in a sticky bottom bar. The size line adds how the card renders on the phone.

### Filter values source (dashboard editor)
Each filter of the dashboard editor's filter list carries a source for the values the viewer picks from. The filter's own fields come first: "العنوان الظاهر للمشاهد", "الاسم في SQL" (mono, LTR, with the hint "تكتبه البطاقات `{{city}}`"), "نوع القيمة" and "يقبل أكثر من قيمة".
- **The source group:** a segmented control with "يكتبها المشاهد", "قائمة ثابتة", and "من استعلام", and one line under it on what each source means. A filter sends only the source it shows: the fixed values or the query, never both. Switching source keeps what the other sources held until the filter is saved.
  - *Typed by the viewer:* nothing more to set.
  - *Fixed list:* the textarea, one value per line.
  - *Query:*
    - "المشروع" is a select, with the note that the query runs on that project's database, limits, and timeout. A new query starts on the dashboard's project.
    - Then comes the SQL block (132px, resizable, 170px on phones, syntax colours), under a run bar: the last preview time and value count, then "معاينة القيم".
    - The hint under the block states the column rule. It also says the query cannot use dashboard filters such as `{{region}}`.
    - A failed preview shows the cause in coral under the SQL's preview and says that saving is still allowed, because viewers will see the list's error.
    - Saving with an empty query, or with no project, stops before sending and says why under the block.
- **Preview:** it runs the unsaved SQL through the card editor's preview route, with the project's limits, and never uses the cache. It keeps the first 1,000 values.
  - It first says which column is sent and which is shown, with each column name in LTR mono.
  - It then has two tabs: "كما يراها المشاهد" draws the chip and the first rows of the panel inert, with the panel's own rows and footer, and "القيم" shows a table with the columns "يُرسل إلى البطاقات" and "يظهر للمشاهد" (the first 8 rows, then a count of the rest).
  - A result over 1,000 values adds a bordered note: the list keeps the first 1,000 in the query's order, and the admin can narrow the query or switch to a typed field.
  - A result that is not one or two columns shows the same Arabic sentence the viewer would get, and no list.
  - While the SQL is newer than the last preview, the run-bar time turns warn ("آخر معاينة 09:14، قبل آخر تعديل") and the preview dims to 50%.
- **Phone:** the source control stacks its label over the tray, and the form and the preview stay in one column.
- **Not built from the reference comp:** `docs/design/filter-values-comp.html` draws these settings as a workbench with a 300px filter list and a 420px preview column, and keeps one primary button at a time. The shipped screen keeps the existing filter list, with the source setting inside each filter's row, and "حفظ الفلاتر" stays its one primary button.

### Not built in v1
The reference comp shows these, but v1 does not build them (owner, PROJECT_PLAN 2.9):
- After v1: the ⌘K search trigger and the global "جديد" button in the top bar, and the segmented period control.
- Not planned: the sample-data tag, because Mijhar ships no demonstration data.
- Removed (owner, PROJECT_PLAN 2.12): the end-side inspector, the cards' "عرض الاستعلام" action, and the "رمز الخطأ" line. The reference comps are updated to match.

The sections above still describe them, for when they are built.

## Do's and Don'ts

### Do:
- **Do** separate regions with a 1px seam or one tonal step (bg → panel → panel-2), and nothing heavier.
- **Do** keep the accent to selection, links, focus, the single primary action, and the primary series, and read it from the three accent tokens of the active theme.
- **Do** set every compared number in JetBrains Mono with tabular numerals and Western digits.
- **Do** use logical properties for every placement, padding, margin, border, radius, and inset (`inline-start`, `inline-end`, `start`, `end`), including inside LTR wrappers.
- **Do** wrap SQL, code, keyboard hints, and chart time axes in an LTR container.
- **Do** render all four states for every card. The empty state must say why it is empty and offer the next action, and the error state must offer a retry.
- **Do** pair every state colour with a glyph or a word.
- **Do** keep an Arabic `aria-label` on every icon-only control and a 2px accent focus outline on everything interactive.
- **Do** honour `prefers-reduced-motion` by turning off transitions and animations.

### Don't:
- **Don't** use drop shadows, floating cards with gaps between them, or a hero number. Depth is tonal.
- **Don't** add letter-spacing to Arabic text.
- **Don't** use `left`, `right`, `margin-left`, `text-left`, or other physical properties in layout.
- **Don't** derive the light theme by inverting the dark one. Each light value is tuned on its own.
- **Don't** let a client accent tint the syntax colours, the state colours, or the comparison series.
- **Don't** use the accent as a status colour, a decorative background, or a large fill other than the primary button and the data marks.
- **Don't** hard-code colours, fonts, or spacing outside the single tokens file.
