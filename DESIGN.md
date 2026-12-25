---
name: مِجهَر (Mijhar)
description: Read-only dashboards and a table explorer over your own MySQL, built Arabic-first so that a board reads like a printed page.
colors:
  bg: "#0a0c0f"
  page: "{colors.bg}"
  panel: "#1b1f26"
  panel-2: "#262b33"
  seam: "#2d333c"
  seam-strong: "#4b545f"
  ink: "#eef0f2"
  ink-2: "#c5cbd3"
  muted: "#a3abb6"
  accent: "#4cb5d5"
  accent-text: "#6cc6e2"
  on-accent: "#08161b"
  up: "#6cc48a"
  down: "#f08a7c"
  warn: "#e3b341"
  prev: "#78808b"
  pale: "#3a424d"
  slice-2: "#9aa8b5"
  slice-3: "#707e8c"
  slice-4: "#4e5b68"
  slice-5: "#363f49"
  field: "color-mix(in oklab, var(--color-accent) 45%, black)"
  on-field: "{colors.ink}"
  field-mass: "oklch(from var(--color-accent) min(l * 0.72, 0.51) calc(c * 0.72) h)"
  grid: "#282d35"
  skel: "#2b3139"
  syntax-keyword: "#6cc6e2"
  syntax-param: "#e3b341"
  syntax-function: "#c8a2f0"
  syntax-comment: "#858c96"
  accent-wash: "color-mix(in oklab, var(--color-accent) 15%, transparent)"
  ink-hover: "color-mix(in oklab, var(--color-ink) 84%, var(--color-panel))"
  nav-on: "color-mix(in oklab, var(--color-ink) 11%, transparent)"
  nav-hover: "color-mix(in oklab, var(--color-ink) 6%, transparent)"
  light-bg: "#dfe6ea"
  light-panel: "#ffffff"
  light-panel-2: "#f1f4f6"
  light-seam: "#d4dce1"
  light-seam-strong: "#b4bec7"
  light-ink: "#14171b"
  light-ink-2: "#39414a"
  light-muted: "#545d68"
  light-accent: "#0e7799"
  light-accent-text: "#0b6f8f"
  light-on-accent: "#ffffff"
  light-up: "#1a7541"
  light-down: "#b83529"
  light-warn: "#8c5c00"
  light-prev: "#818892"
  light-pale: "#d3dbe1"
  light-slice-2: "#5b6e79"
  light-slice-3: "#8498a3"
  light-slice-4: "#b0bec6"
  light-slice-5: "#d4dde2"
  light-field: "var(--color-accent)"
  light-on-field: "var(--color-on-accent)"
  light-field-mass: "color-mix(in oklab, var(--color-accent) 84%, oklch(from var(--color-on-accent) calc(1 - l) 0 0))"
  light-grid: "#e8ecef"
  light-skel: "#d5dde2"
  light-syntax-keyword: "#0b6f8f"
  light-syntax-param: "#8c5c00"
  light-syntax-function: "#7b4bb3"
  light-syntax-comment: "#5f6771"
typography:
  board-title:
    fontFamily: "Alyamama, IBM Plex Sans Arabic, system-ui, sans-serif"
    fontSize: "29px"
    fontWeight: 700
    lineHeight: 1.3
  headline:
    fontFamily: "Alyamama, IBM Plex Sans Arabic, system-ui, sans-serif"
    fontSize: "26px"
    fontWeight: 600
    lineHeight: 1.35
  title:
    fontFamily: "Alyamama, IBM Plex Sans Arabic, system-ui, sans-serif"
    fontSize: "18px"
    fontWeight: 600
    lineHeight: 1.6
  title-card:
    fontFamily: "Alyamama, IBM Plex Sans Arabic, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 500
    lineHeight: 1.6
  body:
    fontFamily: "Alyamama, IBM Plex Sans Arabic, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.6
  control:
    fontFamily: "Alyamama, IBM Plex Sans Arabic, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 500
    lineHeight: 1.6
  label:
    fontFamily: "Alyamama, IBM Plex Sans Arabic, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.6
  label-small:
    fontFamily: "Alyamama, IBM Plex Sans Arabic, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.6
  figure-kpi:
    fontFamily: "Alyamama, IBM Plex Sans Arabic, system-ui, sans-serif"
    fontSize: "40px"
    fontWeight: 700
    lineHeight: 1.08
  figure:
    fontFamily: "Alyamama, IBM Plex Sans Arabic, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.6
  code:
    fontFamily: "JetBrains Mono, Alyamama Mono Fallback, ui-monospace, monospace"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.75
  mono-small:
    fontFamily: "JetBrains Mono, Alyamama Mono Fallback, ui-monospace, monospace"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.6
rounded:
  hair: "3px"
  xs: "5px"
  sm: "8px"
  md: "10px"
  sheet: "18px"
  full: "9999px"
spacing:
  2xs: "4px"
  xs: "6px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  cell: "20px"
  cell-seamed: "24px"
  xl: "24px"
  topbar: "60px"
  field: "44px"
  control: "40px"
  option: "36px"
  tool: "32px"
components:
  button-secondary:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "0 14px"
    height: "40px"
    typography: "{typography.control}"
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.panel}"
    rounded: "{rounded.sm}"
    padding: "0 14px"
    height: "40px"
    typography: "{typography.control}"
  button-sign-in:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.sm}"
    height: "44px"
    typography: "{typography.control}"
  button-icon:
    textColor: "{colors.ink-2}"
    rounded: "{rounded.sm}"
    size: "40px"
  card-action:
    textColor: "{colors.muted}"
    rounded: "{rounded.sm}"
    size: "32px"
  card-spaced:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sheet}"
    padding: "14px 20px 18px"
  card-seamed:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    padding: "14px 24px 18px"
  card-lead:
    backgroundColor: "{colors.field}"
    textColor: "{colors.on-field}"
  segmented:
    backgroundColor: "{colors.panel}"
    rounded: "{rounded.md}"
    padding: "3px"
  segmented-option:
    textColor: "{colors.muted}"
    rounded: "{rounded.sm}"
    padding: "0 10px"
    height: "36px"
  filter-chip:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "0 12px 0 14px"
    height: "44px"
    typography: "{typography.control}"
  search-trigger:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.muted}"
    rounded: "{rounded.sm}"
    padding: "0 8px 0 12px"
    height: "40px"
  nav-item:
    textColor: "{colors.ink-2}"
    rounded: "{rounded.md}"
    padding: "0 8px"
    height: "40px"
  sql-block:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    typography: "{typography.code}"
    rounded: "{rounded.md}"
    padding: "10px 0"
  tooltip:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "9px 11px"
  table-header:
    textColor: "{colors.muted}"
    typography: "{typography.label}"
    padding: "0 14px"
    height: "44px"
  table-cell:
    textColor: "{colors.ink}"
    padding: "0 14px"
    height: "44px"
  tag:
    textColor: "{colors.muted}"
    typography: "{typography.label-small}"
    rounded: "{rounded.xs}"
    padding: "0 8px"
    height: "22px"
  skeleton-bar:
    backgroundColor: "{colors.skel}"
    rounded: "{rounded.xs}"
    height: "12px"
---

# Design System: مِجهَر (Mijhar)

## Simplicity, beauty and clarity

Make the main task obvious at first glance. Use a readable body size and a prominent, comfortably sized button labelled with its outcome. Give related controls a shared alignment and enough room to breathe. Remove duplicate choices and reveal infrequent options on demand. Keep the consequences of changing permissions visible before confirmation.

On a narrow screen, stack controls and wrap labels. Preserve the type scale, generous touch targets and visible focus. Use the existing tokens for body text, controls and spacing. Check the actual task with long labels and enlarged text. An independent design reviewer records the evidence and verifies fixes on the working screen before a visual change merges, as specified in section 4 of PROJECT_PLAN.md.

## Overview

**Creative North Star: "The Lit Answer"**

A board reads like a printed page: one number stands on the brand's colour, huge, in the interface's own digits, and everything around it is quiet. The accent belongs to the answers (see The Accent Answers Rule). The primary button is ink; the sign-in button alone keeps the brand's colour, because that page holds no answer.

The **frame** (`bg`) is tinted: the top bar, the sidebar and the ground. What a page stands on is `page`: the frame's ground, or on a joined board one sheet of panel (`.on-sheet`). At the start of the screen sits one sidebar of places: home, favourites, projects with their nested folders, and the way to the databases. The page shows what is in the place (the One List Rule, under Navigation). An admin sees the same clean board as a viewer, and opens a card's editor from the card itself.

**The Editor-Only SQL Rule.** SQL and filter syntax such as `{{city}}` appear only inside the two editors an admin opens: the card editor, and the dashboard editor's filter settings (each filter's SQL name and hint, and its values query). Dashboards, filter chips, value lists and their states, card states, other admin screens, and messages never show them, not even to an admin. Machine error codes such as `query_timeout` appear nowhere in the interface, the editors included: each code has its own Arabic sentence, and the code stays in the server log (owner, PROJECT_PLAN 2.12).

Text is 14 to 16px nominal, set for Arabic, and colour is spent on meaning. Arabic is its native language.

Dark is the default. Light is its own palette, not an inversion. Each organization can replace the accent, so the accent is three tokens per theme (fill, text, on-accent), and every one must pass WCAG AA.

## Colors

Keys prefixed `light-` are the light values of the unprefixed (dark) roles. In `tokens.css` each role is one `--color-<role>` variable that a `[data-theme="light"]` block reassigns. Components use the role name. The derived roles (the washes, the hovers, `field` and `field-mass`) are `color-mix` of other roles, so a client accent carries them along.

### Primary
- **Console Cyan** (accent / light-accent): the answers' colour, and the white-label slot: an organization replaces it. Charts take their series colours by the organization's chart colour mode (below).

**Chart Palette** (fixed order, never cycled; passes the dataviz palette checker: lightness, chroma, colour-blind and normal-vision separation, 3:1 contrast):

| Slot | Dark (on #1b1f26) | Light (on #ffffff) |
| --- | --- | --- |
| 1 cyan | #3fa9c9 | #0479a3 |
| 2 orange | #dd7b2e | #c95f14 |
| 3 blue | #7b93f0 | #3f5fd6 |
| 4 amber | #c49117 | #a77800 |
| 5 rose | #e2689a | #c2336f |

Sixth and later series fold into one "أخرى" series in the prev grey. A comparison series (previous period) always takes prev, not a slot. Legends name every series when there are two or more.

**Chart colour modes.** The identity settings choose one of two. Every chart, bar list, gauge, progress bar and funnel, on screen, on the public page and in the PDF, reads its colours as `--color-series-1` to `--color-series-5` (`tokens.css`); a single series takes the first.
- **Follow the brand** (default): series 1 is the accent fill, the client's or Mijhar's. Series 2 is the client's second colour, derived with the 3:1 fill test alone because it carries no text; without one, the first slot from slot 2 whose OKLab distance from every brand colour is at least 0.10. The rest come from the slots in order from slot 2, then slot 1, leaving out those within 0.10 of a brand colour. A left-out slot returns only when five series have nothing else.
- **Fixed:** the Chart Palette from slot 1, single-series charts included, whatever the brand.

A second colour is refused when its chroma is below 0.04, because it would merge with the prev grey, and when in either theme its OKLab distance from the first fill is below 0.10, or below 0.06 under protanopia or deuteranopia (Viénot 1999). It is judged only while charts follow the brand, and kept either way.

**Numbers:** thousands separators on every number shown. A figure is written with the digits that are read, and the exact value is on hover, in the copy and in the file: a drawing writes a DECIMAL with at most two digits after the point (three that are not zero below one), a table writes an amount with two and any other DECIMAL as returned, and names beside bars and cells of a coloured table round to whole numbers once the largest is in the thousands. Emails and alerts keep every digit. Identifier columns (`id`, `*_id`, primary and foreign keys in the explorer) stay raw. Amount columns chosen in `visual_config.money` carry the official Saudi riyal symbol (SAMA, 2025) drawn as an embedded SVG sized to the figure's cap height, in the figure's colour, placed per SAMA's usage guide, with "ريال سعودي" as its accessible name. CSV exports stay raw.
- **Cyan Ink** (accent-text / light-accent-text): the accent when it is text or a small icon: links, the favourite star, the monogram's letter. In dark it is a lighter tint of the fill, and in light a darker one.
- **On-Accent** (on-accent / light-on-accent): text and icons on an accent fill. The default identity fixes it in tokens (`#08161b` on the dark accent, white on the light one). A client colour takes its on-accent by the Per-Theme Lightness Rule.
- **Accent Wash** (accent-wash, 15% of the accent): a checked row in a list of choices, the SQL lines a pill wrote, and the monogram tile. Text selection uses the same mix at 35%.

### Secondary
- **Rise Green** (up): good news and the "مكتمل" dot. **Coral Fall** (down): bad news, the "ملغى" dot and the destructive button. **Pending Amber** (warn): in-progress status such as "قيد الشحن".

### Tertiary
- **Previous-Period Grey** (prev): comparison series, the compared point of a trend and reference marks, quiet so the current period reads first.
- **Pale** (pale): the marks beside the one that leads. **Slices** (slice-2 to slice-5): a small pie's slices after its largest, a step paler each.
- **Syntax set** (syntax-keyword, syntax-param, syntax-function, syntax-comment): SQL keywords, `{{parameters}}`, function names, and `[[optional]]` brackets and line numbers. These colours are fixed and do not follow a client accent.

### The Field
**field** is the brand's colour under a number (the accent with 45% black in dark, the accent in light), **on-field** is written on it, and **field-mass** is a trend's body there, a step away from the words. The `on-field` utility re-points every role inside: inks, state and series colours become on-field, `pale` and `panel-2` become field-mass, `panel` becomes field. A menu opened from such a card stays outside it.

### Neutral
- **Frame** (bg): the top bar, the sidebar and the ground of pages and spaced boards. **Page** (page) is `bg`, and `.on-sheet` turns it to `panel`.
- **Panel** (panel): cards, sheets, fields, filter chips, buttons, and everything that floats over a page. **Raised Panel** (panel-2): the hover of a button or of a table row, the pressed segment of a tray, and quiet wells.
- **Seam** (seam): hairlines between joined cells and groups. **Strong Seam** (seam-strong): borders of fields, buttons, filter chips and floating panels; the chart crosshair and baseline.
- **Ink / Ink 2 / Muted** (ink, ink-2, muted): primary text and the primary button's fill (**ink-hover** under the pointer); card titles, legends and nav items; metadata, units and axis labels.
- **Nav on / Nav hover** (nav-on, nav-hover): the open place on the frame, the chosen one of a few quiet choices, a selected row; and the hover of a menu row or a named action. Ink mixed with transparent, so they sit on any ground.
- **Grid** (grid): chart gridlines and the row rules inside tables. **Skeleton** (skel): loading bars.

### Named Rules
**The Accent Answers Rule.** The accent marks an answer (the lead card, the leading mark, the first series), the selected ring, the active-tab underline, links and focus. It is never a button's fill (sign-in excepted), a background of the frame, a navigation state or a status colour.

**The Three-Token Accent Rule.** The accent is never one value. Each theme carries a fill, a text variant, and an on-accent colour, and a client-chosen accent is accepted only when all three pass WCAG AA in both themes.

**The Per-Theme Lightness Rule.** A client types its brand colour once. For each theme the colour keeps its OKLCH hue and chroma and moves only its lightness, toward contrast (lighter on the dark grounds, darker on the light ones), in steps of 0.004, until it passes; one that already passes is used as typed, and a result outside sRGB loses chroma, never hue. The fill has at least 3:1 against the theme's worst ground (dark `#262b33`, light `#dfe6ea`) and at least 4.5:1 with its on-accent, which is white or `#0b0d10`, whichever contrasts it more. The text token is the fill, moved further if needed to 4.5:1 on the same ground. The one refusal is a colour with OKLCH chroma below 0.04. Mijhar's own identity keeps its hand-tuned tokens. The server and the browser run the same arithmetic, held together by one table of test vectors.

**The Syntax State Rule.** State takes the colours of syntax highlighting: green good, coral bad, amber pending, always with words or a glyph. On the field the state colours are white, and the words carry the news. Pending Amber also marks the exposure warning of a public link and a link shown once; Coral Fall also marks revoking.

## Typography

**UI and figure font:** Alyamama, from Google Fonts, 400 to 700, for Arabic script and for the digits and number signs (`font-ui`, `font-figure`). The digits come from a small file of their own and are all one width. Latin letters and punctuation in interface text use the Latin of IBM Plex Sans Arabic, bundled at 400/500/600 (then system-ui, sans-serif)
**Code:** JetBrains Mono (with ui-monospace, monospace), for code, SQL, table and column names, ids in code, emails and keys. Arabic letters inside mono text (a column alias, a string in SQL) fall back to Alyamama at its optical size, never to a system face

**Character:** Alyamama, the owner's chosen face, makes a figure and its sentence one voice. Its Latin reads as a serif, so Latin words in interface text ("CSV", initials, Latin user names) use the Latin of IBM Plex Sans Arabic.

### Hierarchy
Sizes are nominal (see the Optical Size Rule).

- **Board title** (700, 29px, 1.3, balanced): the name of a dashboard, home, a folder, a question's page. Phones use Headline.
- **Headline** (600, 26px, 1.35): the auth card's heading, and page titles on phones.
- **Title** (600, 18px): panel and sheet headings, and a heading card.
- **Card title** (500, 16px, ink-2): a card's heading on a board, on up to two lines before it is cut. It is quiet, because what is under it is the answer. A figure card, a bar list and ranked bars keep one line on desktop. A dashboard tile's name is 600 in ink.
- **Body** (400, 16px, 1.6): the base size and line height for running text.
- **Control** (500, 15px): buttons, filters, segmented options, nav items, and table body text.
- **Label** (400, 14px, muted): breadcrumbs, descriptions, captions, legends, units, the facts of an answer (its rows, its period), and table headers (500).
- **Card figure** (700, 1.08): sized by the card. `clamp(28px, 20cqi, var(--figure-max))`, shrunk further when its own measured width would pass the card's, so it is never cut. The ceiling is 64px in a one-row card, 176px in two rows, 200px in three (above 760px), and `min(232px, 26dvh)` on the answer stage. A period comparison's total shrinks to stay on one line, to 16px at the least, and past that it wraps.
- **Figure** (15px; 18px leading a list row; 13px small): values, counts, times.
- **Code** (JetBrains Mono 400, 14px, 1.75): the SQL block and a table's name. **Mono small** (13px): names in code, NULL, keyboard hints (⌘K).
- **Label small** (400, 13px, muted): axis labels, period names on a trend, tags.

### Named Rules
**The Optical Size Rule.** Alyamama renders small, so a UI or figure size is multiplied by a per-face factor, `--fs`: 1.1 for Alyamama, 1 for IBM Plex Sans Arabic (the default when no face sets it). The factor is set next to `--font-ui`, and a future face change sets its own factor there. JetBrains Mono sizes are never scaled. The bundled Latin of IBM Plex Sans Arabic sits inside the scaled sizes, so its `@font-face` carries `size-adjust: 91%`.

**The No-Tracking Rule.** No text takes letter-spacing.

**The Own Digits Rule.** Every number a person reads is set in `font-figure` with tabular numerals, never in the mono. Figures use Western digits with comma grouping (1,284,500), and Arabic labels and units sit beside them. From three digits before the point, a card's large number writes its decimals at 0.46 of the size, at weight 500 and lighter ("4,528,473" then a small ".83"). A small figure ("12.5%") stays whole.

## Layout

The app is a grid under a 60px top bar: one 240px sidebar at inline-start, then the main area. Both stand on the frame with no line. The sidebar is on every page except the card and text editors, and a person may hide it (the choice is kept in the browser). Each region scrolls on its own. **The One List Rule** (below, under Navigation) says what the sidebar lists and what the page lists. Every placement uses logical properties, never left or right. Where `docs/design/navigation-comp.html` differs, the sidebar below holds.

The dashboard has 24 internal grid units. A quarter spans 6 units, a third 8, a half 12, two thirds 16, three quarters 18 and a full row 24. These sizes can coexist on a single board.

The organisation picks one of two card shapes for every dashboard at once, in settings › identity and appearance (owner decision, 2026-12-09, `docs/reports/ux-review.md`). It replaces the per-dashboard `layout` field of PROJECT_PLAN 2.7, and no dashboard differs from another. Both are first class on every screen; neither is a fallback of the other.

- **Seamed** (default, متلاصقة): the board's page is one white sheet that meets the frame, with its top corner at inline-start rounded 18px above 760px. The cells share hairlines (a 1px gap, each cell's 1px `seam` outline), with a hairline over and under the board, and the board runs to both edges of the page. No radius on a cell.
- **Spaced** (منفصلة): borderless cards with 18px corners (`rounded-sheet`), 20px apart (16px at 1240px and below, 14px on phones), on the frame's ground.

Home, folder and database grids (see Map grids), a question's answer, the builder's parts and the miniature take the same shape. `useBoardLayout` is the one source. Settings, alerts and reports keep the frame's ground and spaced cards in both shapes: they are forms, not a board.

Each dashboard tab is a board of its own that follows every rule here. A heading card splits the board into segments. On the seamed board, empty cells inside a segment are blank panel, so the sheet stays whole.

Arrange mode sets card place and size; the card editor sets size too. A card of an arranged tab sits in its saved column and row, and the cells it leaves free stay blank: panel on the seamed board, ground on the spaced one. A tab nobody has arranged flows its cards in order. On phones every board reads in order, row by row from inline-start. `width` spans 1 to 24 units. `height` spans 1 to 3 rows of a fixed row unit, so cards in one row line up: 1 row suits a KPI, 2 rows a chart, 3 rows a long table. The row unit is 192px. Content taller than its card scrolls inside the card. On phones the board has 2 columns and keeps the same row unit, but a row that holds a figure card or a text card grows with its words; charts, lists and tables never stretch a row.

A cell is padded 14px on top and 18px underneath, and at each side 20px on a spaced card (16px on phones) or 24px on the sheet (14px on phones). A table and a trend run past this padding to the card's edges, and a table's outer columns start under the card's title. The page is padded 18px on top, 24px at the sides and underneath (14px at the sides on phones). A single fixed choice applies at once unless an edit is pending. Typing and multiple fixed choices wait for Apply, which submits the draft together. Clear filters appears with an applied value and leaves the open tab and unrelated URL parameters intact.

Control heights are tokens in `tokens.css`: `topbar` 60px, `field` 44px (inputs and filter chips), `control` 40px (buttons, search, nav rows), `option` 36px (segmented options) and `tool` 32px (card actions). Phones keep their own larger touch steps (40 to 52px).

Responsive behaviour:
- **1240px and below:** the sidebar narrows to 228px; map grids drop a column (tiles five to four).
- **1060px and below:** tiles take three columns.
- **760px and below:** the page scrolls as one document. The top bar becomes sticky at 52px, the sidebar becomes an inline-start drawer (up to 320px wide or 88vw), and search collapses to a 40px icon. The segmented period control spans the full width. The board drops to 2 columns, so KPIs sit two per row and charts and tables span both. A KPI, progress bar or gauge up to one third wide takes half the row. The rest span both columns. Reading boards narrower than 720px also use these proportions in reading order, independently of the sidebar. The stored desktop coordinates stay intact. A line chart's legend is hidden.

Direction: the page is RTL. The SQL block, result previews, keyboard hints, and the chart area (plot, x axis, and y axis order) are wrapped in `direction: ltr`, so time runs left to right. Tooltips and words written on a plot switch back to RTL for their Arabic text.

## Elevation & Depth

The only `box-shadow` uses are inset rings that mark state (selection and the pressed segment) and a panel-coloured halo around a chart dot. **What floats is the page's own white** (`FLOATING` in `components/menu.ts`): menus, popovers, value lists, side panels and chart tooltips are panel behind a 1px strong seam with 10px corners. A menu's rows are 44px, an icon and its words, and light with `nav-hover`; focus goes back to the button that opened it. A bottom sheet, a dialog and the drawer separate from the page with a scrim. The toast alone is ink with panel text, because it speaks over any ground.

### Named Rules
**The Tone-Not-Line Rule.** A card has no border and no shadow. Depth and separation come from tone (frame, panel, raised panel) and space, or one shared hairline. Lines separate rows and joined cells, and outline controls and floating panels.

**The Inset Selection Rule.** Selection draws inside the element (`box-shadow: inset 0 0 0 1px accent`), so nothing changes size.

## Shapes

Five radii, by what the thing is: `hair` 3px for marks, bars and swatches; `xs` 5px for tags, tick boxes and skeleton bars; `sm` 8px for buttons, filter chips, pills and other controls; `md` 10px for fields, menus, popovers, tooltips, desktop dialogs and the SQL block; `sheet` 18px for cards, page panels, the auth card, the answer stage and the top of a bottom sheet. Avatars and status dots are full circles. Cells of a joined sheet have no radius.

Icons are inline SVG lines (18px by default, 1.75 stroke, round caps and joins, `currentColor`): 16px in tree rows and menus, 14px for chevrons and marks, 20px for the settings gear.

## Components

### Buttons
A button is a bordered label until it is the one primary action.
- **Shape:** 8px corners, 40px tall, 14px inline padding, 8px gap to the icon.
- **Secondary (default):** panel fill, 1px strong-seam border, ink text. Hover fills with the raised panel.
- **Primary:** ink fill and border with panel text. Hover is `ink-hover`. One per region at most; in the editor it is "تشغيل" or "حفظ البطاقة", never both.
- **Sign-in:** the one button in the accent with on-accent text, 44px and the card's width. Hover mixes 14% ink into the accent.
- **Danger:** a dashed border in coral at 60%, with coral text. Hover turns the border solid and adds a 12% coral wash. It always sits apart from the other actions, next to a line that says what deletion touches.
- **Icon button:** 40px square (32px on a card), raised-panel hover. Each icon button has an Arabic `aria-label`.
- **Named action** (`NAMED_ACTION`, and `LINE_ACTION` alone on a line): icon and word in ink-2 with no border, 40px tall, `nav-hover` under the pointer. On phones a row of them is one line of columns as wide as their words, 48px tall, the icon over its word.
- **One of a few choices** (`CHOICE`): the same quiet words, the chosen one filled with `nav-on` at 600. The forms of an answer, a card's sizes and the parts of an editor are chosen this way; a tray (below) is for the choices of a form.
- **Focus:** every interactive element uses a 2px accent outline with a 2px offset.
- **Transitions:** colour, 150ms.

### Segmented control (tray)
- **Style:** a 10px panel tray with a 1px seam border and 3px padding, holding 36px options in muted text.
- **State:** the pressed option (`aria-pressed="true"`) takes the raised panel, ink text, weight 500, and an inset 1px strong-seam ring. On phones the tray spans the full width and its options share the space equally.

### Single-choice fields
Use the native menu and keyboard controls throughout the app, including the database and folder in the editor. Reserve 36px at the end of the field for one vertically centred chevron, inset 12px from the edge. The chevron follows the interface direction even when a column name reads left to right. Long values end in an ellipsis. Forced colours restore the platform arrow.

Controls with their own chevron keep it. Multi-selects and list boxes keep their platform presentation.

### Filter select
- **Style:** a 44px panel chip with 8px corners and a 1px strong-seam border. The muted field name comes first and the current value second at 600 ("المدينة كل المدن"), with a muted chevron at the end. Hover fills with the raised panel. A linked filter is the same chip.
- **Phones:** the chip is 52px, the name in label-small over the value, two chips in a row; one left over takes the whole row.

### Period filter
Two `date` filters of a dashboard that the admin paired (`range_to`) show as one chip, first in the filter bar. Pairing changes nothing in the cards' SQL: the two filters keep their names, so a Metabase dashboard works as moved. A dashboard without a pair keeps its two date fields.

- **Chip:** the Filter select chip. The muted "الفترة", the name of the period, then its dates in muted text ("الفترة آخر 30 يوماً 11 نوفمبر – 9 ديسمبر"). A custom period shows its dates alone, and no value reads "كل الوقت". The open chip takes the accent border. On phones it hides the dates and takes a place beside another chip; a custom period spans the row.
- **Panel:** 520px under the chip, aligned to its inline-start edge, in the panel colour with 10px corners, a strong-seam border and no shadow. A 200px column of radio rows, each with its name and its dates muted below it, the checked row on the accent wash; ArrowUp and ArrowDown walk them. Beside it the custom column: "من" and "إلى" as native date inputs (LTR, in the figures' face) and the primary "تطبيق التاريخين". Both dates are required and the start may not come after the end; a broken rule shows one coral line and disables the button. The footer is one line about the link: a ready-made period moves with the days, two dates stay fixed. It shows no SQL variable or value (the Editor-Only SQL Rule).
- **Phones:** a bottom sheet over a scrim, with a grab bar, 48px preset rows, the two dates side by side and a full-width apply button.
- **Ready-made periods apply at once and close the panel;** the custom dates apply with the button or Enter. Every card that uses the two filters runs again; the others do not.
- **Meanings** (the link holds the words, and the server counts them on the day of the run): اليوم `@day:0`..`@day:0`, أمس `@day:1`..`@day:1`, آخر 7 أيام `@day:6`..`@day:0`, آخر 30 يوماً `@day:29`..`@day:0`, آخر 90 يوماً `@day:89`..`@day:0`, هذا الشهر `@month:0`..`@day:0`, الشهر الماضي `@month:1`..`@month_end:1`. "آخر N أيام" is today and the N − 1 days before it. The end date is inclusive. "كل الوقت" is both values empty. Two values that match none of these are a custom period.
- **Dates shown** are counted by the browser from its own date, in Gregorian months with Western digits, joined by a spaced en dash ("7 نوفمبر – 6 ديسمبر", "1 – 31 أكتوبر" within a month); the year appears only when a range spans two years.
- **Editor:** a date filter that takes one typed value has "يكمل فترة مع", a list of the other such filters. The line under it says the end includes its last day. A dashboard holds one pair.

### Filter value list
A filter whose values come from a query opens a panel of values under its chip. The list is asked for only when a viewer opens the filter, never when the dashboard opens. A filter with a fixed list keeps its checklist or select, and a filter without a list stays a typed field.

- **Chip:** the Filter select chip, unchanged: the muted name, then the value, then a muted chevron. The chip is at most 320px wide on the desktop, and the value is cut with an ellipsis.
  - No value: "الكل".
  - One value: its label.
  - Two values: both labels joined by "و" ("الرياض والخبر").
  - Three or more: a count with its Arabic count word ("3 قيم").
  - A value shows as the link carries it until the list has been opened once, because the labels come with the list. A bare ID shows in code.
  - The open chip takes the accent border.
- **Panel:**
  - It sits 6px under its chip, aligned to the chip's inline-start edge, and moves inward when it would cross the filter bar's end.
  - It uses the panel colour with a strong-seam border and 10px corners, and no shadow.
  - Its height is at most `min(500px, 100vh − 170px)`, and only the list scrolls.
  - It is a non-modal dialog. Esc, "إلغاء", or a click outside closes it without applying, and focus returns to the chip. ArrowDown on the chip opens it.
- **Multiple choice** (560px wide):
  - *Search:* a 44px field (`inputClass`), focused when the panel opens.
  - *List:* at inline-start. 44px rows, each with a 16px checkbox drawn in the system's colours: a strong-seam box, and when checked, the accent fill with an on-accent check.
  - *Chosen pane:* 200px at inline-end, behind a seam, on the panel mixed 40% toward `bg`. Its heading is "المختارة" with a count. Each chosen value is a 36px row with a 28px "إزالة" button. "مسح الاختيار" is a link below the rows. With nothing chosen, the pane says what the cards show.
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
- **Freshness:** the footer reads the list's size, then when the browser fetched it ("38 قيمة، جُلبت 09:10:00"), with the time left to right. There is no refresh button: the list comes from the same cache as the cards, so a viewer sees a fresh one on the next open after it lapses.
- **States** of the list itself. These are separate from the cards' states.
  - *Loading:* six skeleton rows (with skeleton boxes for multiple choice). The search field is disabled and reads "جارٍ تحميل القائمة".
  - *Empty:* "قائمة «المدينة» فارغة الآن." with one line on what the cards show. An admin also gets "فتح إعداد الفلتر". A viewer reads that the cards show all values, and that the dashboard's admin can check the source.
  - *Error:* "تعذّر تحميل قائمة «المدينة»." with the cause in one Arabic sentence and "إعادة المحاولة" when a retry can help. An admin also gets "فتح إعداد الفلتر". There is no machine code and no SQL. The cards keep running with the applied values.
  - *A value in the link that the list no longer has:*
    - The cards still run with it, so the link shows what its sender saw.
    - Once the list has been opened, the chip adds a warn triangle with an Arabic label.
    - A line under the filter bar names the value in code and says it is no longer in the list, with "إزالتها من الفلتر".
    - In the chosen pane, the value shows as it is, with "ليست في القائمة الآن" in warn under it.
    - The warn colour is always paired with the triangle or the words (the Syntax State Rule).
    - A list cut at 1,000 does not raise this state: the value may sit past the cut.
- **Applying:** applying a list updates the link and runs again every card that uses the filter. Each card shows its skeleton meanwhile. A list filter applies from its own panel, together with any typed value waiting in the bar. The bar’s "تطبيق" is for pending text, individual date fields and multiple fixed choices.
- **Phone (760px and below):**
  - The chips share rows two by two.
  - The panel is a bottom sheet 86vh tall over the scrim, with a grab handle, 18px top corners, a 16px title row with a 40px close button, and a 44px search field.
  - Rows are 48px.
  - The chosen pane becomes a wrap of outlined tokens above the footer, with the pending-change line above the tokens.
  - The footer wraps: the size and time first, then "إلغاء" and a full-width "تطبيق", 44px tall.

### The Answer Leads
Three screens show an answer: a question's page, the question builder and a dashboard. They share these rules (owner, 2026-12-22), and where an older line of this file differs, these hold.

- **The answer is the largest thing on the screen.** At 1440 by 900 a question's answer takes at least 60% of the height, and the builder's at least 45% with a measure, a breakdown and a condition chosen. A single figure fills its stage; it is never small text in an empty panel.
- **Every common action shows its name** (see Named action), and one is primary at most. Only rare or destructive actions go in "…". Nothing a person needs appears on hover alone.
- **One place for each thing.** A page's name and its actions share the first line. The name keeps at least 240px beside them; one longer than 28 letters asks for 384px and so takes a line of its own on a laptop (`nameRoom`). Under them one line holds the filters, a board's tabs or a question's facts (rows, period, "الصفوف غير مكتملة"), the forms of the answer and, last, "تحديث". The answer is the rest. No panel repeats what another shows.
- **Freshness is on its button.** "تحديث 09:14" says when what is on the screen arrived and asks for it again; its accessible name says what it covers. No page has a line of its own for the time.
- **Several numbers in one row** (see KPI cell) stand one under another on the stage, between hairlines, all in one size.
- **The answer stage** (`.answer-stage` in `tokens.css`): the box an answer fills. It sets `--figure-max`, and the figure grows with its container up to it (`min(232px, 26dvh)`; see Card figure). A stage that holds a number stands on the field and writes in `on-field`, its trend included (see The lead card). Its padding is 24px at the sides (16px on phones) and 18px underneath.

- **Both card shapes** (see Layout) reach these three screens whole. Seamed, parts share hairlines and a question's stage runs to the edges of the main area under one. Spaced, the stage, and the builder's side panel, rows and answer, are 18px-cornered cards 16px apart (14px on phones) inside the page's margins. `.answer-stage` takes the shape as `data-shape`.

### Cards / Containers (board cells)
- **Shape:** spaced, a borderless card with 18px corners; seamed, a square cell with its hairline (see Layout).
- **Background:** panel, or field for the lead card. A query card does not change on hover.
- **Header:** the card title, then in muted text the period of a KPI series ("ديسمبر 2026"), or the year and the unit a chart's labels leave out ("2026، بالريال"), then two buttons at inline-end that are always there: "كبّر", which opens the card on the answer stage over the page, and "⋯" (`aria-label` "إجراءات البطاقة") with every other action by name. An active alert bell stands before them. They draw at 32px with 18px icons, lighter until the pointer or the keyboard is in the card, and are 44px targets. In a card half a phone wide "كبّر" is the first row of the menu, so the title keeps the line. The menu keeps one order: for whoever edits, "تعديل البطاقة" (it opens the card editor), then the card's question, refresh, the download formats after a seam ("تنزيل CSV", "تنزيل Excel", "تنزيل PDF"), and the alert. Its foot says when the card's result arrived. A card of a shared metric or of a comparison of periods has no download, no saving and no alert, enlarged too.
- **Freshness:** the board's "تحديث" carries the time of the oldest answer on show. A card carries no time of its own.
- **Four states:** every cell renders one of four states. *Loading* shows pulsing 12px skeleton bars that follow the card's shape (a 24px bar for a KPI value, a 170px block for a chart, and label-plus-bar rows at the bar list's 56px column and 16px bar height). *Empty* explains why and offers the next step ("لا توجد نتائج لهذه الفلاتر. جرّب فترة أطول أو مدينة أخرى." with "مسح الفلاتر" and "آخر 90 يوماً"). *Error* states the cause in one Arabic sentence and offers "إعادة المحاولة"; an admin also gets "فتح في المحرر". It shows no machine code (the Editor-Only SQL Rule). *Data* shows the content. Non-KPI cells hold a 290px minimum height in the first three states, so the board does not jump.

### The lead card
The first card of a tab that runs a query, in the board's order, when it is a KPI (`leadCard`); whoever arranges the board chooses it by putting it first. Text and heading cards do not count. It is the same on the board, the public page, arrange mode, the miniature and the PDF: `field` under the whole cell and `on-field` on everything in it, at its saved size. On the answer stage and in the enlarged card any KPI stands on the field, except in a table view.

### Plots that write their own values
A plot of one series writes names and values on its marks instead of drawing axes and grid lines:
- **Columns:** value above and name inside the foot (`flat`), name below columns too short (`flat-under`), or both inside, reading up, when flat words do not fit (`upright`). The leading column (the longest, or the one a filter holds) takes the series' colour and the rest are `pale`; the one under the pointer takes the colour too. A column takes 84% of its slot, up to 112px. One period alone stands as a column, since a line of one point says nothing.
- **Line and area:** on zero (`body`), a lone line over a 16% fill and an area solid, periods named at the foot. The highest point is dotted and named; the last is written beside the plot's end, over its period from 420px.
- **Axes:** every other plot: several series, a negative value, columns too thin for words, under 220 by 96px, or a line whose lowest value is over half its highest, which keeps its own range.
- **Words:** bold, in the unit of the largest, three digits that matter ("413 ألف", "1.26 مليون"; plain below 100,000). Tooltip and table hold the exact figure. Money carries the riyal symbol; where no value does, "بالريال" stands beside the plot.
- **Rule:** `pale` never marks a mark with no value written on or beside it.

### KPI cell
The card title, then the figure, then the change as one sentence: "أعلى بـ5.9% من 4,276,253.20" ("أقل بـ…"; "بلا تغيير عن …"). The colour of "أعلى بـ5.9%" says whether it is good news (`better`): green or coral, and white on the field. The sentence is label size, growing with a tall card or a stage, and wraps rather than hide. In a one-row card the figure and sentence stand at the card's foot, so the figures of a row share one line. The KPI also has a series mode: see "KPI over a time series".

- **Which number:** the column the card names (`y`), else `current_value`, measured against `previous_value`. When nothing says which, every column of the first row is a number of its own under its name (the person's for it, in their order), all in one size. A one-row card reads them across and a taller one down, side by side only where each has 136px; on a phone they stand one under another. The page, the print, the email and the alert read the same rule (`kpi.ts`, `reports/rows.rs`).
- **A value that is not a number** is written smaller; a date in words.

### Line chart
One series takes its face from "Plots that write their own values". With axes, a lone line is 3px; several are 2.5px, and a comparison series is 1.5px in prev; strokes do not scale. Gridlines use the grid colour, and the baseline uses the strong seam. A legend sits above the chart when there are two series or more. Hovering shows a 1px strong-seam crosshair, a 10px accent dot and the tooltip, a floating panel with the date and each value; with one series it is one line, the name and the value. The tooltip flips to the other side of the crosshair past 55% of the width. Y-axis labels use abbreviated Arabic units ("45 ألف").

### Pie ring

When the pie value is automatic, prefer the first available numeric column other than `id` or a name ending in `_id` (case-insensitive). Keep the first available numeric identifier as a fallback. An explicit value column always wins. The dashboard and PDF share this selection.

Keep the first twelve categories in query order and any later slice with at least 1% of the total. Combine smaller remaining slices into “أخرى” only if there are at least two. Keep each named slice linked to its source row. A long legend scrolls. On phones, lists with more than five names use two columns below the ring. Long names span both columns and can wrap onto a second line. With five slices or fewer, the largest (or the one a filter holds) takes the accent and the rest `slice-2` to `slice-5` by size. Larger pies use shades and hue rotations derived from the five theme slots, with grey reserved for the combined slice. The builder offers no pie for values that make no total.

The pie is a ring with a 62% hole. The sum is HTML text at 700 in the figures' face, with the riyal symbol for amounts and a muted total caption. The figure shrinks to fit. Cards narrower than 240px hide the centre figure. A one-row card keeps the ring and tooltip only. In taller cards the legend sits beside the ring and shifts below on phones or at a content width under 420px.

Beside the ring, every name has its percentage and, where the figures fit within nine characters, its value. On a phone keep the compact name and share. Hovering or focusing a legend row highlights the corresponding slice without covering the total. Pointing at a slice shows its value and share and brings its row into view within the legend. On desktop the combined row stays visible at the foot of a scrolling legend. Selecting a named category retains the dashboard’s existing filter or row actions.

### Chart axes
In every Chart.js chart (line, area, and vertical bars), x-axis labels stay horizontal and are never rotated. Labels that would overlap are skipped evenly. A category label wider than its slot is cut at its end with an ellipsis, and the tooltip shows it whole (owner, PROJECT_PLAN 2.9). Dates on the plot and in the tooltip are written in Arabic with Western digits: the day and the Gregorian month name ("6 نوفمبر"), a month-only value as its month, and the time kept after the date when the value carries one. The year is written once: beside the card's title when every date shares it, and on the labels when the chart spans more than one. A single month alone keeps its year. The value axis carries at most 4 labels, at round steps. All labels on one value axis share one unit, chosen from the largest label: plain numbers with thousands separators below 10,000 ("1,000" and "800", never "1 ألف" over "800"), "ألف" from 10,000, "مليون" from a million, "مليار" from a billion. A chart card one row tall (height صغير) hides its legend and keeps at most 3 value labels, so the plot and the x-axis labels fit without clipping.

### Bar list
Each row has its name (at least a 56px column), a bar 22 to 26px tall that takes its share of the card's height (48px on the stage), and the value at 600 at the bar's end. Rows stand together from the top, at most 40px each. The longest bar, or the lit one, takes the series' colour and the rest are pale. Where the list's largest value is in the thousands, values are written whole; the exact one stays in the title and the table. In a cell narrower than 320px each row stacks instead: the label at start and the value at end on one line, then the bar across the full width at 8px, so a long amount never squeezes the bar to a sliver. The loading skeleton takes the same stacked shape in a narrow cell. A footer carries the total, unless the values make none: averages, extremes, shares and distinct counts added together are the total of nothing (`addsUp`). The bar list is the drawing of a single bar series with a few categories in the أعمدة type. The أعمدة أفقية type draws ranked or multi-series categories with the rules below.

### The Reference Mark Rule
A reference a figure is measured against takes `prev`, the comparison grey: the compared point of a trend, the goal tick on a progress track, the band scale around a gauge. Colour states the verdict only with a glyph or a word beside it (the Syntax State Rule). No type has a needle dial, a 3D or trapezoid funnel, or a decorative gradient.

### KPI over a time series
The KPI type gains a mode. "قيمة واحدة" is today's KPI (one row, one column or `current_value` and `previous_value`). "سلسلة زمنية" reads a date column and one value column and compares the last row with the one before it. It is a mode, not a new type, because the reader sees the same thing: a figure and its change. Only the shape of the result differs, and that is the editor's business.

- **Head:** the card title, then the period of the figure as muted metadata ("ديسمبر 2026", "أسبوع 30 نوفمبر"), written as the Chart axes rule writes dates.
- **Figure:** the card figure, with the riyal symbol when the value column is in `visual_config.money`.
- **Change line:** the KPI sentence, then "في" and the period before ("أقل بـ2.3% من 1,142,700 في نوفمبر"). It wraps in a narrow cell and is never hidden.
- **Colour of the change:** `better` decides it. With "الارتفاع" (the default) a rise is green and a fall coral. With "الانخفاض" (returns, costs, delivery days) a fall is green.
- **The trend:** the whole series as a body with no axes, in an LTR wrapper so time runs left to right, running to the card's edges and foot. On a plain card it is a 16% fill under a 2.5px line; on the field it is `field-mass` alone. From 70px tall the periods are named inside its foot, only where each whole name fits. It carries no marks at rest.
  - 1 row and 400px of content or wider: beside the figure block, at inline-end.
  - 1 row, narrower: a short body under the figure when 8px or more are left, otherwise none.
  - 2 rows or more: under the figure, across the cell.
  - Hovering marks a pair: the point under the pointer filled, the one before hollow in `prev`, joined by a dashed `prev` rule at the earlier height, and a tooltip with both values and the change. The tooltip sits beside the pair, never over it: after the current point, or before the previous one past 55% of the width, and at the plot's bottom when the pair is in its upper half.
- **Rows:** fewer than 2 rows shows the figure without a change line. A NULL value takes the KPI's NULL rule.

### Progress bar
- **Figure:** the KPI figure, then "من" and the goal in muted figure style ("431,200 من 500,000"), on one line: the figure gives up some size for the goal, never going under 22px to make room. In a cell under 250px the goal leaves this line for the foot.
- **Track:** 12px, `grid` colour, square at inline-start and rounded 3px at inline-end. The fill is the accent and grows from inline-start, like the bar list.
- **Goal tick:** a 2px `prev` tick 22px tall at the goal's place, with a 2px panel halo so it reads over the fill.
- **Under the track:** "86.2% من الهدف" (the percentage at 500) at inline-start, and "المتبقي 68,800" at inline-end. Under 250px of content the start reads "86.2% من 500,000" and the remainder is left out.
- **Past the goal:** the track's scale becomes the value, so the goal tick moves inward. The accent fills to the tick, a 2px gap follows, and the overshoot continues in green (coral when `better` is "الانخفاض", for a budget). The line under it reads "▲ تجاوز الهدف بـ7.7%" in the same colour, and "الهدف 500,000" at inline-end; under 250px, "▲ تجاوز 7.7%" and "من 500,000".
- **Size:** suited to 1 by 1 or 2 by 1. In a taller cell the block stays at the top, like a KPI.

### Gauge
- **Shape:** a 180-degree arc in an LTR wrapper, filling clockwise from the minimum at the left to the maximum at the right, as a physical dial does. The track is `grid`, the value arc is the accent (the gauge's one data series), 9 to 14px wide (a seventh of the radius), and a 2px ink tick marks the value's end.
- **Bands:** always three, set by two boundaries, drawn as a ring just outside the arc with hairline breaks at the boundaries. The ring is the scale the value is read against, so it is `prev` at 2px; only the band the value sits in is tinted, 4px, in its state colour (coral, amber or green). The dial never shows all three state colours at once. "الاتجاه الأفضل" decides the order: with "الارتفاع" the bands are ضعيف, متوسط, جيد from the minimum, and with "الانخفاض" they reverse.
- **Inside the arc:** the KPI figure, and under it the band's name in its colour ("جيد"). A value past the maximum fills the arc and reads "فوق الحد الأعلى"; below the minimum, "تحت الحد الأدنى". The value tick stops at the arc's inner edge, and under a 70px radius the figure sits lower, so the tick never touches it.
- **Labels:** the minimum and maximum under the arc's ends, and each boundary just outside the ring, in small muted figures, when the gauge is 120px tall or more.
- **Key:** the three bands with an 8px swatch, the name and the range ("جيد 80–100"); the current band's swatch takes its state colour and its text ink at 500, and the other swatches are `prev`. It sits beside the gauge in a 1-row cell 400px or wider, and under it in a cell of 2 rows or more. A 1 by 1 gauge has no key, because the band's name inside the arc already says it.
- **Size:** the radius stops at 130px. The gauge centres in its cell.

### Horizontal bars
A new type for ranked categories, many rows, or up to five series. The bar list stays as the "أعمدة" type's drawing for a few categories with one series.
- **Direction:** the category labels sit at inline-start (the right in Arabic), and the bars grow from them toward inline-end, so the eye reads label, then bar, then value, in reading order. The chart is not wrapped in LTR: categories are not time.
- **Rows:** each row has the label, then the bars. One series draws the bar list's bar with its value at its end: the leading bar in the series' colour and the rest pale. Two to five series draw 10px bars stacked inside the row, each with its own small value; a comparison series (`previous_*`) draws in `prev` and its value in muted, and the others take the Chart Palette slots.
- **Long labels:** the label column is as wide as its longest label up to 40% of the cell, and a longer label is cut at its end with an ellipsis and shows whole in its title.
- **Narrow cell (under 320px):** each row stacks, as in the bar list: the label (and, with one series, its value) on one line, then the bars across the row.
- **Order and length:** rows keep the query's order (sorting belongs to the SQL). The card shows whole rows only: rows that do not fit are dropped from the end and counted on a muted last line ("و3 غيرها"), never cut in half. The CSV and the editor's rows tab carry every row. This replaces the scroll-inside-the-card rule for this type.
- **Legend and footer:** the legend sits above the rows when there are two series or more and the cell is 2 rows tall or more, on the phone too, because no axis mark names the series. The footer carries the first series' total over every row, shown or not; a 1-row cell drops the footer so the rows get the room.

### Bars with a line
- **One plot, LTR:** time or categories run left to right, as in every Chart.js chart.
- **Which is which:** the editor sets each value column to "أعمدة" or "خط". By default the first value column is bars and the rest are lines. Bars draw first; lines draw over them with a 6px panel-coloured halo under a 2.5px stroke, so a line stays readable where it crosses a bar.
- **Colours:** the Chart Palette slots in series order (slot 1 the first bars, slot 2 the first line); a comparison column takes `prev`.
- **Axes:** one axis when every series shares it. When a line is set "على محور ثانٍ", the bars' axis stays at the left and the line's axis goes to the right, both with the Chart axes rules (at most 4 labels, one unit per axis, 3 labels in a 1-row card), and the gridlines follow the left axis, the right axis's labels sitting on the same gridlines. The editor turns the second axis on by itself when the largest values differ by more than 10 times, and the admin can turn it off.
- **Naming the axes:** above each axis sits the swatch of its series (a square for bars, a short line for a line) and its unit (the riyal symbol, "%"). These marks stay in a 1-row card, where the legend is hidden, so the two scales are never confused.
- **Legend:** above the plot at inline-start; a line on the second axis adds "المحور الأيمن" in muted.
- **Hover:** one crosshair, the hovered bars at full colour and the rest at 55%, a dot on each line, and one tooltip with every series' value. The tooltip flips past 55% of the width, as in the line chart.
- **Narrow plot (under 260px):** the time axis shows only its first and last labels, anchored to the plot's ends.

### Funnel
- **Rows (default):** each step is a line with its name at inline-start, its count, and its share of the first step at 500 at inline-end ("17.4%"); under it a 10px track in `grid`, the full width of the first step, with the step's accent fill from inline-start. The empty part of each track is what that step has lost since the first.
- **Between steps:** a muted line with a down arrow and the conversion from the step before ("28.1% من السابقة"). The lowest conversion in the funnel turns coral, takes a down triangle and adds "أكبر انخفاض بين المراحل", after the comma, so the percentage stays the share that remained.
- **Across (a 1-row cell 480px or wider):** the steps sit side by side from inline-start, divided by seams, each with its conversion above it (a chevron toward inline-end, the percentage, and "من السابقة" from 760px), its name, its count, its track and its share of the first step. The lowest conversion takes the coral down triangle; the sentence naming it is in the screen-reader text.
- **Dense:** when the steps do not fit the cell, the lines between steps fold away and each step's conversion moves onto its own line, before its count, in small muted figures (coral with the down triangle for the lowest), under a one-line header naming the three figure columns ("من السابقة", "العدد", "من الأولى"), so every step, the last included, stays in view. In a cell under 320px the dense layout drops the count column (it stays in the title, the screen-reader text and the CSV) so the step names keep their room. Each track sits 2px under its own line and 12px above the next step, so a bar is never nearer the next step's name than its own. Only past that does the list scroll.
- **Order:** steps keep the query's order, and the first is 100%. A later step larger than the one before shows its conversion above 100% as it is.
- **Phone:** a 1-row funnel on the phone takes 2 rows and draws as rows.

### Screen readers
Each card that draws on canvas or SVG carries `role="img"` and one Arabic sentence built from its data; cards drawn in HTML keep their text in the DOM and hide only the bars.
- **KPI series:** "الإيرادات الشهرية: 1,284,500 ريال في ديسمبر، ارتفاع 12.4% عن نوفمبر (1,142,700)، وهو اتجاه جيد. السلسلة 12 فترة من يناير إلى ديسمبر."
- **Progress:** "مبيعات ديسمبر مقابل الهدف: 431,200 من هدف 500,000، أي 86.2%." It adds "تجاوز الهدف" past the goal.
- **Gauge:** "رضا العملاء: 84 على مدى من 0 إلى 100، في نطاق جيد (80 إلى 100)." It adds "القيمة فوق الحد الأعلى" when it is.
- **Horizontal bars:** a list (`ul`) of label and value; the list's label is "أعمدة أفقية: …، 8 فئات وسلسلتان، ديسمبر ونوفمبر. الأعلى الرياض 3,120، والأدنى تبوك 210."
- **Bars with a line:** "رسم مركّب: الإيرادات أعمدة ومعدل التحويل خط على محور ثانٍ، 30 يوماً من 7 نوفمبر إلى 6 ديسمبر. أعلى الإيرادات 49,000 في 2 ديسمبر."
- **Funnel:** an ordered list (`ol`) of steps; the list's label is "قمع من 5 مراحل: زيارة المتجر 48,200، وينتهي بإتمام الشراء 1,930، أي 4.0% من الأولى. أكبر انخفاض بعد مشاهدة منتج."

### Four states
Each new type follows the board's four states, with skeletons in its own shape: a 24px figure bar and a 12px line (KPI, progress, with a 12px track for progress); a pulsing `skel` arc (gauge); label and bar rows (horizontal bars); name and track pairs (funnel); a block (bars with a line). KPI, progress and gauge are KPI-like: in a 1-row cell their empty and error states are one short sentence and one button, and they do not take the 290px minimum. The others follow the non-KPI rule.

### Data table
- **Header:** 44px, 14px muted text at 500, a seam bottom rule. A name stands over its values: text at the start, numbers at the end, in both directions and in every table (card, explorer, previews). Sortable headers are ink-2 buttons whose chevron shows on hover, on focus and while sorted; touch screens show it always.
- **Rows:** 44px, 15px text, 14px inline padding, grid-colour rules between rows. Hover fills with the raised panel. The outer columns start and end on the padding of the card that holds the table, under its title: the card's own on a board, 20px elsewhere. A selected row is filled with `nav-on`.
- **Values:** numbers are in the figures' face at 500 and end-aligned; an amount is written with two digits, the exact one on hover. An identifier is a label: as stored, at the start, selectable whole, and its column fits its longest value up to 20 characters. An identifier is `id`, a name ending `_id`, an Arabic name opening with "رقم", or a key from the schema.
- **Dates:** a reader's table (a card, an answer, the rows page, the PDF) writes them in words ("20 ديسمبر 2026 21:56", seconds only when not zero). A builder's table (the explorer and the editor's previews) shows them as MySQL prints them. A column whose dates are all the first of a month is written as months ("ديسمبر 2026"), with the exact date on hover. A column of dates fits its longest value. Copy and CSV keep the value as returned.
- **Other:** a foreign-key value is a link. Status is a 7px dot plus a word. A table on a page of its own sits in an 18px-cornered panel.
- **Lists of tables** (a database's page, the tables beside the SQL): those a person named first, then those that hold rows, then the empty ones, each by name (`usefulFirst`).

### Coloured table
One measure over two breakdowns is a table whose cells carry the measure's strength: `accent` from 5% to 38% of the way to the highest over panel, the one highest cell in the full accent, blanks and negatives without colour (`matrix.ts`). Cells are 4px apart with 5px corners. The names of both axes and the totals stay in sight while it scrolls, and the column side's name with the unit stands over its names. Rows and columns keep the question's order, dates in their own. A name a filter knows has a light dotted underline and is pressed for the filter; the cells are not pressed one by one. Totals stand only under values that make one.

### Pivot in levels
The design is `docs/design/pivot-levels.md`. It is drawn as the other tables, without colour. The table scrolls inside its own frame, at most 24rem tall. The column names stay at its top, and in a frame of 16rem or more the row names stay at its side, so no figure is read without both. A row opens and closes with a button 44px tall.

### Models, metrics, linked filters, board links and period comparison
Each has its own design in `docs/design/`: `data-models.md`, `shared-metrics.md`, `linked-filters.md`, `board-links.md` and `time-compare.md`. `docs/reports/analytics-212.md` holds what the reviewer measured and decided. In the look: the catalog lists models, their questions and their metrics as the pages' own cards, with only "موقوف" marked; a comparison of periods sizes its total to its place, as a card figure, and takes a whole row on phones; the way back from a linked board stands on the frame's ground over the page and names the board it goes to.

### Click on a mark (filter and rows)
A mark filters the dashboard when its card's category column has the SQL name of one of the dashboard's filters and the filter accepts the value. It opens the rows behind it when its card has a rows source (`rows: true` in the dashboard reply) and the value can be sent (up to 1,000 characters; the column name up to 64). The name is the whole mapping; there is no mapping screen, and a click is never configured per click. A card whose `click` is `"off"` has neither action. The KPI, progress bar and gauge have no category and are never clickable. Neither is a NULL or blank value, the folded "أخرى" slice, a comparison series, or a table cell of a column no filter names. A mark that can do neither is plain: no pointer, no hover fill, no tab stop. A table has no category column: its cells open rows only in a column a filter is named after, or in the card's x when it sets one.
- **Hit area:** a column's whole slot and its label; a bar-list, horizontal-bar or funnel row, whole; a pie slice or its name row; a line's nearest point; a table cell's text, 44px on touch.
- **Mouse:** one action runs at once, with the pointer cursor; two (filter and rows) open the menu below. The hover tooltip gains a last line after a seam in label-small muted: "انقر لفلترة اللوحة بـ «الرياض»", "انقر لإزالة فلتر «الرياض»" when the filter already holds it, "انقر لعرض الصفوف" for rows alone, or "انقر لعرض الخيارات" when there are two. Rows take the raised panel on hover; a table cell underlines dotted. A mark with two actions is `aria-haspopup="menu"`.
- **Touch:** a tap never runs an action. It opens the menu, even for one action, because there is no hover to preview it. The menu is a floating panel up to 310px wide, centred on the pointer and 12px below it, flipped above when the screen ends first. Its first line is the value (600) and the card's figure in muted text; each item has an icon, a verb and a muted line saying where it lands ("عرض الصفوف", "صفوف «الرياض» بفلاتر اللوحة نفسها"), 52px tall, 56px on touch; the filter comes first and rows second. A `menu` of `menuitem`s: it takes focus on the first item, Up, Down, Home and End move, Esc closes and returns focus to the mark, and a press outside, scrolling or Tab closes it. The click a tap sends after the menu opened is ignored for 350ms; a menu opened by mouse or keyboard has no such delay.
- **Writes:** the value replaces the filter's value, as one history entry, so Back undoes it. The same value again clears the filter ("إزالة فلتر «الرياض»").
- **The lit mark:** while the filter holds a value of this card, that mark stays at full strength and the others drop to 55%, with `aria-current="true"` on it. A line keeps the dot on the lit point; written columns and ranked bars give it the series' colour. In a table the chosen cell is 600 with the inset accent ring.
- **The note:** one line under the filter bar, drawn as the tab notice is: "فُلترت اللوحة: المدينة الرياض، من «الطلبات حسب المدينة»." with "تراجع" (one level, to the value before the click) and a close button, `role="status"`. It stays until the filter changes another way or it is closed; there is no timer. Undo and clearing, which leave no note, are read from a hidden status line.
- **Keyboard:** a list, funnel or pie name list is one tab stop (roving tabindex, the lit mark first, else the first); Up and Down move, Home and End jump, Enter or Space clicks. A table moves by cell with the four arrows. A canvas chart (columns, line, area, pie, bars with a line) is one focusable `role="group"` with `aria-roledescription="رسم قابل للنقر"`: Left and Right move along it and show that row's tooltip and highlight, Enter clicks, and a polite line reads "الرياض، 3,120. انقر لفلترة اللوحة بـ «الرياض»". Focus stays on the mark after a click.
- **Screen readers:** a clickable row is a button named "الرياض، 3,120"; its row keeps the drawing's own sentence. A mark that cannot filter says nothing about clicking.

### The rows page
Rows are a page of their own, `/dashboards/:id/rows?card=&col=&value=` with the dashboard's filters in the address, so the link reproduces it. It loads on demand and reads its rows in one request when it opens; it keeps nothing once left, so coming back is a fresh read.
- **Header:** the breadcrumb ends with "الصفوف". The headline names the value ("الصفوف خلف «الرياض»"). One muted line says where it comes from and, when the click came from the board, the card's figure for the value ("من بطاقة «الطلبات حسب المدينة». قيمتها في اللوحة 3,120."); a link opened directly omits the figure. At inline-end: "رجوع إلى اللوحة", "نسخ الرابط مع الفلاتر", a refresh icon button, and "تنزيل CSV". Back goes to the previous page when that was the board, so the mark's place and focus return; otherwise to the board by address.
- **Conditions:** a row of read-only chips in the filter chip's shape without its chevron: the clicked condition first, with the accent border, then the dashboard's filters that hold a value. A muted line says they are the dashboard's own. The page has no filter controls, and the clicked condition cannot be removed.
- **Table:** the card's table in an 18px-cornered panel, without sorting or search, because the order is the rows source's own. Every column the source returns stays, in its order; the clicked column is muted. The panel scrolls inside itself: at most 560px, at least 300px (on a phone it takes the screen under the header, and scrolls both ways).
- **Footer:** the count ("284 صفاً"), or at the limit "أول 1,000 صف. ملف CSV يحوي صفوفاً أكثر، حتى حد القاعدة." (the server cuts at 1,000 rows or 256 KB and says so), and "جُلبت 09:14:08".
- **CSV:** "تنزيل CSV" saves every row up to the database's limit through the same writer as the card's export, and is disabled while the page shows no rows. While it runs, a line in up green says "بدأ تنزيل الملف: كل الصفوف حتى حد القاعدة"; a cut file shows the export notice.
- **States** (each takes the table's place; the header and the chips stay): *loading* is ten skeleton rows with "جارٍ تحميل الصفوف" in the footer; *no rows* is "لا صفوف خلف «الرياض» بهذه الفلاتر" with a line that the card's figure may be older than the rows, and "رجوع إلى اللوحة"; *error* is "تعذّر تحميل الصفوف" with the cause in one sentence, "إعادة المحاولة" when a retry can help, and for an admin "فتح البطاقة في المحرر"; *no permission* is "الصفوف تحتاج صلاحية على مشروع هذه البطاقة"; *a card that no longer has rows* (a missing card, a card without a source, or `click` off) is "لم تعد هذه البطاقة تعرض صفوفاً"; a link without a card, column or value says it is incomplete. No machine code is shown, and no SQL.
- **Back to the board:** focus and scroll return to the mark that opened the page, or to the card's plot when the mark is a canvas.

### Dashboard tabs
A dashboard is either one board, as today, or a set of two or more named tabs. Each tab is a board of its own. Filters belong to the whole dashboard, never to a tab.

- **Place:** the filter bar and tabs share a row when both fit, with the dashboard-wide filters at the start and tabs at the end. At narrower widths, the tabs sit below the filters. Phones keep the sticky strip above the board. Filter actions on phones get their own row so the selected values stay readable.
- **No tabs, no strip:** a dashboard with no tabs shows no strip and no empty space for one. A dashboard is never left with a single tab: deleting the second-to-last tab returns it to an untabbed board.
- **Strip:** a 40px row with a seam bottom rule across the main column. Tabs are text buttons with 22px between them, in 15px muted text; hover turns ink. The open tab is ink at weight 600, with a 2px accent underline that sits on the seam. The underline slides to a newly opened tab over 200ms with the standard ease, and reduced motion snaps it.
- **Long names:** a tab name stays on one line, up to 26ch, then ends in an ellipsis; the full name is its `title` and appears whole in the all-tabs menu. The strip never wraps to a second row.
- **Overflow:** when the names do not fit, the strip scrolls sideways (scrollbar hidden) and fades 44px at each edge that has more tabs (a `mask-image`, not a colour). A 36px "كل التبويبات" button with the tab count pins to the inline-end of the strip. It opens a menu on the raised panel (strong-seam border, 10px corners, up to 340px wide) listing every tab in full, one 40px row each, the open one marked with a check in accent text. Opening a tab scrolls it to the centre of the strip.
- **URL:** the open tab is written into the address as `?tab=<id>`, beside the filter values, so "نسخ الرابط مع الفلاتر" shares the tab too. After copying, the title row says "نُسخ الرابط: يفتح «<tab>» بالفلاتر نفسها" in up green for 4 seconds. A link to a tab that no longer exists opens the first tab, with a one-line notice under the strip: "التبويب في الرابط لم يعد في هذه اللوحة، فعُرض التبويب الأول." (panel, strong-seam border, an info icon in accent text, a close button).
- **Running:** a tab's cards run when the tab first opens, never before. While they run, each query card shows its own skeleton; text and heading cards arrive with the dashboard and render at once. A tab opened again shows the results it already has. Changing a filter reruns the open tab only; the other tabs rerun when they are next opened. The title row's refresh button refreshes the open tab (`aria-label` "تحديث بطاقات هذا التبويب"), and the freshness line in the filter bar describes the open tab.
- **Keyboard:** the strip is a `tablist`. Arrow keys move focus between tabs (in RTL, ArrowLeft goes toward inline-end), Home and End jump to the ends, and Enter or Space opens the focused tab. Activation is manual, so arrowing past a tab never runs its queries.
- **Phone (760px and below):** the strip sticks under the 52px top bar on the page's colour and bleeds to the screen edges. Tabs are 44px tall in 16px text, names end in an ellipsis at 22ch, and "كل التبويبات" shows only its count and chevron.
- **States:**
  - *Empty tab:* a 290px panel with 18px corners: "لا بطاقات في هذا التبويب بعد" and a line that says where the cards are. An admin also gets "إضافة إلى «<tab>»", which opens the dashboard editor on that tab. The refresh button and freshness line are hidden.
  - *Text-only tab:* no skeletons, no freshness line, and no refresh button, because nothing runs.
  - *Dashboard loading:* skeleton bars for the breadcrumb, title, description, two filters, four tab names on the strip's seam, and the board's cells.
  - *Dashboard error:* the breadcrumb stays; a 290px panel says "تعذّر تحميل اللوحة" with the cause in one sentence and "إعادة المحاولة". No strip is drawn, because the tabs are unknown.

### Heading card
A heading names a section of a tab's board.

- **Shape:** it is not a cell. The board breaks at a heading: the cards before it close one board segment, the heading sits on the ground, and the cards after it open a new segment. This holds for both shapes.
- **Type:** Title (600, 18px, 1.45, balanced wrapping) in ink. 26px above it (22px on phones), 10px below; 4px above when it opens the tab.
- **Size:** always the full width of the board and one line of its own. It has no width or height setting.
- **No tools:** no edit, refresh, download, freshness, or run time. An admin edits it from the dashboard editor.
- **Text:** plain, one line, up to 120 characters, no formatting.

### Text card
A text card is a note on the board: how a figure is counted, where the data comes from.

- **Shape:** a board cell like any other, in the board's shape and padding. Width 1 to 24 and height 1 to 3 rows, as for query cards. It has no card title or header.
- **Type:** body (16px, 1.7) in ink-2, measure up to 68ch. Bold is weight 600 in ink. Italic is the face's italic. Headings inside the text are 18px 600 (`###`) or 15px 600 (`####`) in ink, 14px above and 8px below. Paragraphs are 8px apart. Lists indent 1.3em at inline-start, with muted markers. Links use the accent text with the standard underline offset and open in a new tab.
- **Overflow:** text longer than the cell scrolls inside it, as other content does. On phones a text card takes the height of its text, so nothing scrolls inside it.
- **Tools:** none of the query tools (no refresh, download, or run time). An admin sees one "تعديل النص" action that fades in on hover or focus, at the cell's top inline-end corner. On phones it is hidden; the dashboard editor is the way in.
- **States:** a text card has no loading, empty, or error state: its text comes with the dashboard.

### Allowed formatting (no library)
The author writes plain text with a small set of marks, and the board renders it with a small parser that lives in one frontend module. Every other mark is shown as typed. HTML is escaped, never rendered.

| Written | Shown |
| --- | --- |
| a blank line | a new paragraph |
| `**text**` | bold |
| `*text*` | italic |
| `[text](https://…)` | a link; only `https://` and `http://` targets become links |
| `- ` or `* ` at line start | bulleted list item |
| `1. ` at line start | numbered list item |
| `### ` (or `#`, `##`) at line start | heading inside the text |
| `#### ` at line start | smaller heading inside the text |

The same marks are the storage format, so an imported Metabase card keeps its text as written.

The dashboard header places edit and refresh before export and public sharing. On phones the download icon keeps its accessible name and the public link keeps its visible label.

### Dashboard editor: tabs and cards
The dashboard editor (`/admin/dashboards/:id`) keeps its sections. Its cards section becomes "التبويبات والبطاقات".

- **Untabbed dashboard:** a panel row says "اللوحة بلا تبويبات." with a secondary "تقسيم إلى تبويبات". Splitting puts every current card into a first tab named "عام" and adds an empty second tab, then opens the first name for editing.
- **Strip:** the same strip as the board, in edit form. Each tab is a 40px button with its name; the open tab shows a 28px "⋯" button beside its name (other tabs show it on hover or focus). After the last tab, a ghost "تبويب جديد" button adds a tab at the end, opens it, and puts its name into edit.
- **Rename:** double-click a name, or "إعادة التسمية" in its menu. The name becomes a 30px input with an accent border. Enter saves and Esc cancels. Names are 1 to 60 characters and unique within the dashboard. An empty or taken name keeps the field open with the reason in coral under the strip. Leaving the field with an invalid name keeps the old name and says so.
- **Order:** drag a tab along the strip; the tab under the pointer takes the accent wash and inset accent ring as the drop target. The menu also has "نقل قبل «<tab>»" and "نقل بعد «<tab>»", so order changes without dragging (WCAG 2.5.7).
- **Delete:** "حذف التبويب" in the menu, in coral, below a seam. It opens an inline panel under the strip (strong-seam border, panel): "حذف تبويب «<tab>»؟" and the card count in words. When the tab has cards, the admin chooses "انقلها إلى تبويب" with a select of the other tabs (the default), or "احذفها معه نهائياً". Moved cards join the end of the chosen tab at their own sizes. When only one tab would remain, a warn line says the dashboard returns to an untabbed board. The panel ends with the danger "حذف التبويب" and "إلغاء".
- **Card list:** below the strip, "بطاقات «<tab>»" with its count, and the region's one primary action, "إضافة إلى هذا التبويب", which opens a menu: "بطاقة استعلام" (the card editor), "نص", and "عنوان" (the text editor). Each row (60px) has the type icon, the title (a text card shows its first line), and a muted line with the type and size in words ("مؤشر، عمود واحد وصف واحد"). At inline-end: a 40px "التبويب" select that moves the card, and a delete icon button.
- **Move a card:** choosing another tab in the row's select moves the card to the end of that tab, fades the row out over 160ms, and says "نُقلت «<card>» إلى آخر «<tab>»." The card editor gains the same "التبويب" select in its settings column, above "الحجم في اللوحة".
- **Saving:** every tab change saves at once, as card rows do today. A status line under the strip names what was saved, in up green; failures name the cause in coral.
- **Phone:** the strip scrolls and fades as on the board, and "تبويب جديد" becomes a 40px plus button with its `aria-label`. Each card row stacks: icon, title and delete on the first line, then the full-width "التبويب" select.

### Text editor
Text and heading cards have their own editor (`/admin/dashboards/:id/widgets/new?kind=text` or `kind=heading` for a new card, and `/admin/widgets/:id` for a saved one, which opens the editor that fits the card). It is the card editor's workbench without a database, SQL, or run. Text and headings need neither, so nothing on this screen runs a query.

- **Focus and header:** as in the card editor: no sidebar above 760px, a breadcrumb back to the dashboard editor, and a headline naming the task ("بطاقة نص جديدة", "تعديل بطاقة عنوان"). At inline-end: the note, "إلغاء", and "حفظ البطاقة", primary only when there is an unsaved change. Save is disabled while the text is empty, and the note says why.
- **Settings column** (320px, 280px at 1240px and below):
  - *النوع:* "نص | عنوان" as a full-width segmented control, for a new card only.
  - *التبويب:* the tab select, when the dashboard has tabs.
  - *الحجم في اللوحة:* six width presets and height صغير/متوسط/كبير for text. For a heading, one line: it spans the board in a line of its own.
  - *التنسيق المسموح:* the marks above as a two-column list, each mark in code beside its rendered result. A heading has no formatting.
- **Writing:** the label "النص", then a toolbar of 36px icon buttons on the `bg` colour (heading inside text | bold, italic, link | bulleted list, numbered list). Each wraps the selection or prefixes the selected lines with its mark. Below is a textarea in 16px body text at 1.7 on the `bg` colour, `dir="auto"`. It starts at 232px, grows with its text up to 520px, then scrolls, so no resize grip is drawn. The foot line says the text is stored as written, and gives the length ("199 / 5,000"). A link whose target is not `http` or `https` turns the foot line coral with the rule. A heading is a 48px single-line input at 18px 600, up to 120 characters.
- **Preview:** under the writing area, live on every keystroke. A line names the place ("في «نظرة عامة»: ربع وصفّان، بجانب الإيرادات اليومية."), then the card renders at its true board proportion beside dimmed ghost cells of its row, as in the card editor. A heading previews between two ghost segments. When the text is taller than its card, the line turns warn and says the card will scroll, and suggests a taller height or a shorter text.
- **Phone:** one column: writing, preview, then settings. Cancel, Save, and the note sit in the sticky bottom bar. The preview line adds that on phones the card takes the screen's width and the text's full height.

### SQL block
The card editor, a SQL question, the builder's "عرض SQL" and the dashboard editor's filter source show it, and nothing else does. The SQL block is a panel inside a strong-seam frame with 10px corners. It is always LTR, 14px mono with 1.75 line height, has muted line numbers in a 30px gutter, and scrolls horizontally instead of wrapping. The field one writes in opens at 5 lines, grows with the text to 10, then scrolls. It uses the syntax token set.

### Navigation
The full rules, routes and needs are in `docs/design/navigation.md`. There is no reference page for the sidebar: this section is the design.

**Projects and databases.** A project is a root folder and folders nest inside it (twenty levels at most). A database stands on its own: it belongs to no project, and each card picks the one it reads (owner, PROJECT_PLAN 2.31).

**The One List Rule.** The sidebar and the page do not put the same list side by side unless the person asks for it. The sidebar holds the places: projects with their folders, and one link to the databases. The page lists what is in the place: folders and dashboards, databases, tables. A folder's dashboards hang under its row while the row is open, and the sidebar does not open the folder whose page is on screen, since the page shows what is in it. Databases and tables are never listed in the sidebar (owner, 2026-12-10, after trying the app).
- **A folder page** (`/folders/:id`, a project's page too) shows the folders inside it and its dashboards as tiles. **The databases page** (`/data`) shows the databases, and **a database page** (`/data/:id`) its tables.
- **Home** (`/`) shows what was opened lately. Favorites and projects are in the sidebar, so the page does not repeat them. `/dashboards` redirects to `/`.

- **Top bar:** 60px tall (52px on phones) on the frame, with no rule under it. It carries the brand, a centred search trigger (see Search), then at inline-end "جديد" for those who may create (see New), the settings button for admins, and the avatar. There is no project switcher. On a phone under 360px an administrator's bar shows the logo without the name.
- **Settings button:** a 40px gear (44px on phones) named "الإعدادات", beside the avatar, for admins only. It opens the identity page and keeps the `nav-on` fill with `aria-current` on every settings page. It stays in the top bar on phones; the brand gives way by truncating.
- **Brand:** Mijhar's own identity is the magnifier with an accent pupil and the wordmark; the magnifier belongs to it alone. A client's logo is 32px tall: a square one (aspect 1.5 or less) is followed by the product name, a wide one carries the name and stands alone, up to 180px wide. The dark theme takes the dark variant when there is one. Without a logo the name stands alone. A long name is cut with an ellipsis. While the identity is on its way the place is left empty, so a client never sees Mijhar's mark first.
- **Tab:** the browser tab's title is the product name. Its icon is the square logo; with a wide logo or none, the name's first letter (after the article ال) on the light theme's fill in its on-accent, drawn by the server; Mijhar's own identity keeps its icon.
- **Creating:** "جديد" opens a dialog from any page. The folder and home pages keep their own inline strips (below).
- **Account menu:** the avatar opens it: the name, the email in Latin, the role; "المظهر" as a three-way segmented control (داكن | فاتح | تلقائي), focus entering on the checked one; the language; a seam; "الخروج". Personal settings live here and nowhere else.
- **Language switcher:** one row of the account menu, "اللغة" with the name of the language in use, opens in place to one row per language. Each name is written in its own language and script ("العربية", "English") with its own `lang` and `dir`, so it can be found whatever language is current; the current one carries a check at inline-end. Choosing one saves it in the browser and reloads the page: `lang` and `dir` on `<html>` follow it, and every surface mirrors through logical properties alone. Numbers stay Latin digits in every language. Chart pie names stay on the inline-start side of the ring in both directions (owner decision).
- **Sidebar:** 240px (228px at 1240px and below) on the frame, under the top bar, on every page but the card and text editors. Its first row is "الرئيسية" with the 40px "إخفاء القائمة" button at its end; when hidden, a "إظهار القائمة" button starts the breadcrumb of every page, and the choice is kept in the browser. Then, in order: "المفضلة" (starred dashboards with a filled accent-text star; the group is absent with none); "المشاريع" (each project with a chevron, a monogram, its name and the count of the dashboards under it, over its folders, nested, with their counts; an admin's "+" at the group's head makes a project); "قواعد البيانات" (one link to `/data`, with a database icon, for whoever may browse a database and for an admin; it keeps the `nav-on` fill on a database's and a table's page). At the foot, under a seam, the credit "بواسطة مجهر", shown once per screen (the pages that have the sidebar leave it out of their foot; on phones it stays in the page). Outside the settings pages the sidebar says nothing about settings. Items are 40px (44px on phones) with 10px corners, ink-2 text at 500 that turns ink on `nav-hover`; the current place takes `nav-on`, ink at 600 and `aria-current`, so the brand's colour stays with the answers. Counts are small figures at inline-end; a group label is 14px muted at 500. Changing page scrolls the sidebar so the current item is in view.
- **Trash link:** a sidebar row "المهملات" with the `trash` icon in the seamed foot, above the credit, for an admin and whoever builds somewhere; also in the phone drawer, and never on the settings pages. No count.
- **Trash page** (`/trash`): the headline "المهملات" and one muted line, then one seamed list on the panel, newest first, 56rem at most. Each row: the kind's glyph (grid for a dashboard, bookmark for a question), the title as text, never a link, a muted line "لوحة · المجلد · نُقلت قبل ساعتين", and at inline-end "استعادة" and the danger "حذف نهائياً" (under the text on phones, 40px). The permanent delete confirms in a strip inside the row. A locked dashboard keeps both buttons off over the lock's sentence. "تظهر أحدث 500" under a cut list. Loading is skeleton rows, empty says what will show here, an error offers a retry.
- **Moving to the trash:** deleting a dashboard or a saved question reads "نقل إلى المهملات", still confirms in place, says that restoring brings it back, and never says it cannot be undone. Folders and cards are still deleted for good.
- **Settings in the sidebar:** on `/settings/*` an admin's sidebar lists the settings pages and nothing else. Its first row is the way back, "العودة إلى الرئيسية" with an arrow towards the start, in place of "الرئيسية". Under the group label "الإعدادات", one row per page with its icon: الهوية والمظهر, الأشخاص والصلاحيات, تسجيل الدخول, اتصالات قواعد البيانات, تخطيطات Metabase, الروابط العامة, التقارير المجدولة, التنبيهات, سجل الاستعلامات. The phone drawer shows the same, the way back first.
- **Tree:** a project row and a folder row are links to the folder's page, with a chevron button laid over the start of any row that holds folders or dashboards: the name goes to the page, the chevron opens and closes what is inside (`aria-expanded`, named "فتح <الاسم>"). The folders on the way to the open dashboard start open; on a folder page those above it open and the folder itself does not; what the person opened or closed by the chevron stays as they chose. A project carries its monogram and a folder a folder icon, at any depth, 16px of indent a level. An open folder lists its folders, then its dashboards, the open one on `nav-on`. A folder named only as the way down to a granted one shows its name and the folders that lead there, and no dashboards. With one project the project level is skipped: its name heads the group as a link and what is in it sits under it; its own dashboards are left out on its page, which shows them. The search field appears above eight items across all levels, counting projects, folders and dashboards. Filtering expands matching paths and includes the current folder’s dashboards. Clearing the field restores the earlier expansion choices.
- **No joining lines:** indent, the chevron and the `nav-on` fill say where a row sits. No guide line or tick joins a child to its parent.
- **Board in miniature:** every dashboard tile draws its board's first three rows in a 5:2 frame, in the organisation's shape, the lead figure on the field. One mark per card kind: a bold bar (KPI), a line over its body, three bars with the first in the accent, a ring, three rules (table). No figures and no query. An empty board or a table has a plain frame with an icon. Under it: the name at 600, on up to two lines, a muted line ("7 بطاقات · عُدّلت أمس"), the star and the admin's "…". The whole tile opens the dashboard; hover takes `cell-hover`; focus rings the tile inside its edge. On phones the tile is a row with a 96px miniature.
- **Home:** the headline "الرئيسية" and "آخر ما فتحت": the last dashboards and tables opened, from every device, newest first, as the same tiles (a dashboard with its board in miniature, name, place and "فتحتها قبل 20 دقيقة"; a table in the same 5:2 frame with its mark, its name in code and its database), three across (two at 1240px and below, one on phones). The place line opens the current folder or database separately from the tile’s main link. Nothing opened yet: "لم تفتح شيئاً بعد", where to start (the projects in the sidebar), and the first three projects as links. Loading is skeleton tiles; an error is the message with "إعادة المحاولة"; no projects says so and, to an admin, where to add one. An admin has "مشروع جديد" at the headline's inline-end.
- **Folder pages:** `/folders/:id` serves a project and every folder under it (`/projects/:id` redirects to `/`). The crumbs name the whole way down (الرئيسية, the project, each folder); the headline is the name (with the monogram on a project), then "3 مجلدات · 9 لوحات"; at inline-end "تصفية اللوحات" (past eight dashboards) and, for admins, "مجلد جديد", "لوحة جديدة" and the folder's "…". Then each folder directly inside as a group: a heading row (folder icon, the name as a link, the count, the admin's "…"), chips for the folders inside it, and a grid of its dashboard tiles, the groups packed in order on five columns (four at 1240px and below, three at 1060px, one on phones). The page's own dashboards follow, under "لوحات هذا المجلد" when there are folders above them, then its saved questions. Both stand on the same columns, each at least 272px wide (`LIST_COLUMNS`). Admin actions: inline strips to create, rename in the tile or the heading, move through the folder tree dialog with an undo toast (a folder moves with everything in it, and may become a project of its own), delete through a confirmation strip, an empty folder only.
- **Databases page:** `/data` is a grid of the databases the person may browse: the monogram, the name as a link covering the cell, the engine in code, and "معطّلة" for an admin's database that is off. Under the headline, the count; at inline-end for an admin, "اتصالات قواعد البيانات" to `/settings/databases`. No filter and no sort, and listing them reads no schema. With none, an admin reads where to add the first and anyone else is sent home. Loading is five skeleton cells; an error is the message with "إعادة المحاولة".
- **Database page** (`/data/:id`). The "استعلام SQL" action sits opposite the database name. It opens a new SQL question with that database already selected when the user can query it and has a folder to save in. The "تصفية الجداول" field has its own row directly above the tables and fills the available width on phones. Named tables come first, then those that hold rows, then the empty ones, each by name. A cell shows the person's name for the table with its own in code beside it, "نحو 128,400 صف", and a 2px muted rule of its row count on a log scale against the largest table. A table is a page of its rows. Both pages start their trail with "قواعد البيانات", a link to `/data`.
- **Map grids:** the grids of home, a folder page, `/data` and `/data/:id`, their skeletons included, follow the organisation's card shape. Seamed: tiles and cells share their seams in a grid as wide as its cells, and a short last row is its own strip under the grid's start side, so no empty cell is ever drawn. Spaced: borderless cards with 18px corners, as far apart as a spaced board's. A page or a board with nothing on it is one 18px-cornered panel at least 384px tall (290px on phones) that says what that means, what to do, and offers the way to do it to whoever can (`EmptyBlock`); a page that is missing or failed takes the same panel. Tables of rows and the settings screens keep their own shape. While a page loads or after it fails, its headline stands alone: no counts for data that has not arrived.
- **Dashboard head:** the title with its star and public tag, and on its line the actions by name: "تعديل اللوحة" (primary), "أضف بطاقة", "رتّب", "تنزيل", "مشاركة", "تحديث" with its time, and "…" for the rest. A viewer has "نسخ الرابط", "تنزيل" and "تحديث". The description, when there is one, is a muted line under the title. The filters and the tabs share the next line, and it stays at the top of the board while it scrolls, with the dashboard's name joining it once the title has left, before the filters where they leave it room. When it would take more than a quarter of the window, the phone's top bar counted, the filters scroll away and the name and tabs stay.
- **Enlarged card:** "كبّر" opens a card on the answer stage in a full-window native dialog: its title, the applied filters in words, the forms of its answer, its actions by name, and "إغلاق". It draws the result already on the board and sends no query. Escape closes it and focus returns to the card. A card that shows a saved question also has "افتح السؤال".
- Page titles are Board title (Headline on phones). The breadcrumb is left out while the sidebar shows the place, except on phones. The star and public link status sit beside the dashboard name. Refresh stays visible for tabs with runnable cards. Folders and dashboards have distinct glyphs and the databases link has its own divider.
- **Settings:** the pages are listed in the sidebar while one of them is open (above). Folders are managed on their own pages, not on a database's page. The people page shows the permissions each person receives from their role. Administrators edit folder and database grants in the role editor.

### Search
Search finds a dashboard, a card, a table, or a folder by name and shows where it lives. It is one dialog, opened from the top bar or by ⌘K on Apple devices and Ctrl K elsewhere; the shortcut also closes it. It creates nothing and runs no commands. The reference page is `docs/design/find-comp.html`; where they differ, this section holds.

- **Trigger:** the top-bar field (up to 480px) reads "ابحث عن لوحة أو بطاقة أو جدول أو مجلد", and drops "أو جدول" when the person may browse no database. The hint is an LTR kbd. At 760px and below it is a 40px icon.
- **Dialog:** a native modal, 640px wide and 72px from the top, on the panel with a strong-seam border, 10px corners and the 50% scrim. At most `min(600px, 100vh − 104px)` tall, and only the list scrolls. It settles from 6px above over 180ms. The input row is 52px with 16px text and "Esc" at its end. On phones it fills the screen: a 56px input row ending with "إلغاء", and no keyboard footer. Escape, the scrim, or "إلغاء" close it, and focus returns to the trigger.
- **Index:** one request on the first opening, kept for the session and asked again after a change to what it names. Typing sends nothing. The dialog's code loads on the first opening.
- **Before typing:** "آخر ما فتحته" is the server's recent list (up to 8 dashboards and tables, from every device), placed by the workspace tree, so it shows without waiting for the index. With nothing opened, two lines say what search covers. No tabs.
- **Type tabs:** with the first letter: الكل، لوحات، بطاقات، جداول، مجلدات, each with a count, the open one with the 2px accent underline. "جداول" is absent when the person may browse no database. A type with no match dims to 55% and Tab skips it; on phones it hides, except "الكل" and the open one. Tab and Shift+Tab walk them while focus stays in the input.
- **Groups:** by project (the top folder), the current one first and the others by name; inside a project the dashboard blocks, then the folders. Tables stand apart after the projects, under their database ("جداول …"), because a database belongs to no project. A database that could not be read says so in its place, after the others, with "إعادة المحاولة".
- **Location first:** a dashboard row shows its folders under the project in muted text. Its matching cards sit under it on a strong-seam elbow connector, each with its type icon and word. A dashboard that did not match but holds matching cards is drawn muted, as context; so is every dashboard row of the cards tab. In the dashboards tab dashboards stand alone. A block shows 4 cards, then "و… بطاقات أخرى في هذه اللوحة", which opens in place.
- **Rows:** the kind word at the end. A table shows its name in code and its approximate row count ("view" for a view); a folder row shows how many dashboards are under it. A recent row shows its whole path.
- **Matching:** names only, never SQL or values. Every word of the query must appear, in any order. Arabic is folded as in the Filter value list (tashkeel and tatweel dropped; أ إ آ ٱ to ا, ة to ه, ى to ي, ؤ to و, ئ to ي), a leading "ال" on a query word longer than 3 letters is ignored, Latin ignores case, and `_` and `-` count as spaces.
- **Ranking:** each word scores 4 for the whole name, 3 for its start, 2 for a word's start, 1 elsewhere, and the scores add up. A dashboard block ranks by its own score or its best card's, whichever is higher. Ties go to the open dashboard, then the shorter name, then Arabic alphabetical order.
- **Highlight:** matched letters are ink at 600 over an ink-2 name (500 in code). Weight, not colour, so the accent stays for selection.
- **Limit:** at most 100 rows are drawn, and an opened block may add up to 100; a line then says to type more. The counts stay whole. When the index stops at 20,000 cards, a line says so.
- **Selection:** the first row is selected, the arrows wrap, and moving the pointer moves it. The selected row takes the raised panel and the inset 1px accent ring. A combobox input over a listbox, with `aria-activedescendant`.
- **Opening:** Enter or a click. A dashboard opens its page (the open one keeps its filters and tab). A card opens its dashboard on its own tab, scrolled into view, focused, and ringed in 2px accent until focus moves on (`?card=<id>`, dropped from the address once found). A table opens its page, and a folder its folder page.
- **States:** *loading* is five skeleton rows; *error* says "تعذّر تحميل قائمة البحث." with "إعادة المحاولة" and no machine code; *no results* repeats the query, says search reads names only and suggests a shorter word, offers "عرض N في الكل" when other types match, and for non-admins adds "فيما تملك صلاحيته".
- **Footer (desktop):** ↑↓ تنقل، ↵ فتح، Tab النوع التالي، Esc إغلاق, and the result count at the end.
- **Sizes:** rows are 40px, and 48px on phones, where the place sits under the name.

### New

In the data browser, both new questions and SQL inherit the active database. Starting a question on a MySQL table preselects that table if the database is available.
- **Who:** admins, and whoever builds in a folder (`can_build` from the server). Anyone else sees no button, and the search keeps its width.
- **Button and menu:** a secondary "جديد" with a plus (a 40px plus on phones). The menu is 300px wide under it, aligned to its inline-end edge, on the panel with a strong seam, 10px corners and 4px padding. On phones it is a bottom sheet with a grab handle, 48px rows and the scrim.
- **Items:** an icon, a label, and a muted line saying where it lands.
  1. "لوحة جديدة": the open folder, or the open dashboard's, when they build there; else the first they build in. Before the first project it is off ("أنشئ مشروعاً أولاً").
  - "سؤال", second, for whoever also uses a database: the folder it would be saved in, found as a dashboard's is.
  2. "بطاقة في هذه اللوحة": the new-card editor, on the open tab. Off away from a dashboard ("افتح لوحة أولاً") and on a dashboard whose folder they do not build in ("لا تبني في مجلد هذه اللوحة").
  3. "مجلد جديد", admins only: into the open folder, else the first project. Before the first project it makes one.
- **Keyboard:** ArrowDown on the button opens the menu on its first item; the arrows wrap; Escape closes and returns focus to the button; Tab closes.
- **Create dialog:** a 420px modal (on phones a bottom sheet, the primary lowest): the title, "الاسم", then a select of full folder paths ("المجلد" for a dashboard, "داخل المجلد" for a folder). "إنشاء" is primary and off while the name is empty, with "اكتب اسماً أولاً."; while saving it reads "جارٍ الإنشاء" and Escape and cancel wait. A failure is one Arabic sentence. Success opens the new dashboard or folder; cancel returns focus to the button.

### Saved questions
A question is a card's content saved in a folder (PROJECT_PLAN 2.33). It is edited in one place, read on its own page, and placed on any dashboard. Questions never enter the sidebar.

- **Mark:** a bookmark glyph. On a board card it is a 14px muted glyph after the title, named "سؤال محفوظ" for screen readers; beside the page title it is a 22px outlined tag with the same words. The New menu, the add-card menu, and a folder's tallies use the same glyph.
- **Board card:** no "تعديل". Whoever sees the question's folder gets "افتح السؤال", which carries the board's filter values to the page. A card with its own query offers "احفظ كسؤال" to whoever may change it and uses its database; the dialog asks for the folder alone. The dashboard editor's row links to the question and its delete asks "إزالة البطاقة من اللوحة؟ يبقى السؤال محفوظاً.".
- **Page** (`/questions/:id`): the folder trail, the title with the tag, then the actions by name: "تعديل السؤال" (primary), "أضف إلى لوحة", "نسخ النتائج", "تنزيل", "نسخ الرابط", "تحديث", and "…" (the assistant's edit, trash). The second line holds the filters at inline-start and "الرسم | الجدول" at inline-end, a switch of this visit alone kept in the address (`?view=table`), absent when the question is a table. The rest of the window is the answer stage: a plot, a list or a table fills it and scrolls inside, and a figure fills it as a figure. The foot of the stage gives the row count and the time. "في اللوحات" follows below the fold: one line per dashboard in the browse cells with its folders under the name, and how many others are unseen. Marks on this page do nothing.
- **Delete:** inline, under the header. A question that is on a board is not deleted: the strip names the boards the person sees, counts the rest, and says to remove its card first.
- **Editor:** the card editor, with the folder beside the title in place of a dashboard, no size group, a "فلاتر السؤال" tab beside the query (the dashboard editor's filter workbench), and "التعديل يغيّر لوحتين." under the title when boards show it. The preview is the card alone, as the page draws it. With looks alone there is no folder, filters, or click switch.
- **Folder page:** "الأسئلة" after the dashboards, in the browse cells, three across (two at 1060px, one on phones): the type glyph, the title, and "على لوحتين · عُدّل أمس". Lines, not tiles, so they read apart from dashboards. A section or chip of an inner folder tallies its questions with the bookmark glyph, drops a zero dashboard count beside it, and is not called empty for holding questions alone.
- **Dialogs** (add to a dashboard, add a saved question, save as question): 500px, a bottom sheet on phones; a list of names with their places, with a search field past six rows; cancel then the primary.

### Sample-data tag
A 22px outlined tag (strong-seam border, 5px corners, 8px inline padding, label-small muted text) beside the page title reads "بيانات تجريبية" whenever the board shows demonstration data. The page foot repeats it in words ("البيانات المعروضة تجريبية") at inline-start, with the "بواسطة مجهر" credit at inline-end. The credit shows once per screen (the One List Rule): in the column foot when a column shows, otherwise in the page foot, and on phones always in the page foot. A white-label build keeps it.
- **Mobile:** a menu button opens the drawer behind the scrim: the brand and its own close button, then the sidebar as it is (focus enters on the current item). Choosing a link closes it; closed, it is hidden from focus. Tiles become rows, and every grid takes one column.

### Card editor

The SQL header offers an optional table browser. It searches the current schema by table and column names. Expand a table to read the exact column names and types. Escape returns focus to the trigger. On narrow screens the list moves below the editor.
The owner approved this screen in `docs/design/editor-comp.html`. It is a workbench, not a long form.
- **Focus:** above 760px the screen has no sidebar, so the workbench takes the full width beside nothing but the top bar; the breadcrumb is the way back. On phones the menu button still opens the drawer.
- **Header:** a breadcrumb back to the dashboard. The card title is an inline-editable 26px headline, with a dashed seam underline on hover and an accent underline on focus. At inline-end sit the status note, "إلغاء", and "حفظ البطاقة".
- **Settings column:** 320px on the panel at inline-start, 280px at 1240px and below. Seams separate its groups, and each group has a 14px ink-2 heading:
  - *نوع العرض:* a 3 by 4 grid of 50px tiles, 11 types, each a drawn icon over its label. The selected tile takes the accent wash and an inset accent ring. The tiles are grouped by row: مؤشر, تقدم, عدّاد (one figure); خطي, مساحة, أعمدة (time); أعمدة أفقية, مركّب, قمع (categories and steps); دائري, جدول. The grid has four rows, the last with two tiles.
  - *الأعمدة:* an x-axis select, then the value checklist, then the amount checklist with its riyal hint. A pie takes labels and one value. KPI and table show their one-line rule instead of axes. Before the first run, the group says to run the query first. An empty axis shows the column the result picked, marked "تلقائي", and is saved only once the admin changes it; a reset button returns the axes to automatic.
    - *مؤشر:* "يقرأ المؤشر" as a full-width segmented control, "قيمة واحدة | سلسلة زمنية". The series mode adds the date column (a select), the value column (radios), and "الاتجاه الأفضل" ("الارتفاع | الانخفاض") with a line that says what it does to the colours.
    - *تقدم:* the value column; "الهدف" as "رقم ثابت | من عمود", then a number field or a column select; "الاتجاه الأفضل".
    - *عدّاد:* the value column; "المدى" from and to; "النطاقات" as two number fields, "يبدأ «متوسط» من" and "يبدأ «جيد» من"; "الاتجاه الأفضل".
    - *أعمدة أفقية:* the label column; the value columns (checkboxes, up to 5); a line on order and on `previous_` columns.
    - *مركّب:* the x column; one row per value column with "أعمدة | خط"; "الخط على محور ثانٍ" with the reason the editor proposed it.
    - *قمع:* the step column; the value column; a line that the query's order is the funnel's order.
    - Every type keeps the amount checklist where it has amounts.
    - **Number fields** (goal, range, boundaries) are 44px fields, LTR, in figures, end-aligned.
  - *النقر على العلامات:* for a type that has marks, the switch "السماح بالنقر على هذه البطاقة" (on by default; off saves `click: "off"`, which turns off both the filter and the rows), its muted hint, and under it one sentence per fact: "النقر على «city» يفلتر «المدينة»." when a dashboard filter has the category column's SQL name, or "لا فلتر باسم «city». سمِّ الفلتر city ليعمل النقر." when none does (SQL names are allowed here, in the editor), and "والنقر يفتح الصفوف من استعلام «الصفوف عند النقر»." when the card has one. Nothing is said once the switch is off.
  - *الحجم في اللوحة:* six width presets with proportional bars and the height choices صغير, متوسط, كبير. Under them, one muted line names the sizes the type suits ("يناسبه نصف العرض وصفّان"); it never changes the size by itself.
  - *قيم الفلاتر للمعاينة:* the filter chips, marked as not saved.
  - *لقارئ الشاشة:* a last group that shows the sentence the card gives assistive technology, written from the result. Admins see what a screen-reader user hears.
- **SQL editor:** the SQL block, 252px tall and resizable vertically. The run bar has the label at start. At end it shows the last run time and row count, then "تشغيل" with its shortcut: ⌘↵ on Apple and Ctrl ↵ elsewhere, in an LTR kbd. The filter-syntax hint sits under the block. A failed run replaces the hint with the cause in coral and, when the token is known, puts a wavy coral underline under it.
- **Rows on click:** over the SQL area two tabs, "استعلام البطاقة" and "الصفوف عند النقر" (the second carries an accent dot when the card has a rows query, and is offered only for a type with marks). The second has the same SQL block with its own "تشغيل", which previews the query as written with the trial filter values, since the server adds the clicked value's condition itself. Under it: one line says the result must hold the category column, then in up green "نتيجة المعاينة فيها العمود «city»." or in down red that it lacks it, then the preview as a table. "إزالة استعلام الصفوف" empties it, and saving an empty one sends `null`. The tab loads when it opens.
- **Preview:** two tabs, "البطاقة" and "الصفوف" with a row count. "نسخ" and "تنزيل" sit at the row's inline-end (see Result copy and download).
  - The card renders at its true board proportion inside a ghost of its dashboard row. The row unit scales with the column width: 192px at a 287px column.
  - The cards that share its row render as dimmed ghost cells: their titles and two faint placeholder bars, never their data.
  - Segmented controls and inputs inside the settings column sit on the `bg` colour, with 14px labels, so they read against the panel.
  - A line above names the size and the neighbours ("في اللوحة: ثلاثة أرباع وصفّان، بجانب ...").
  - The header tools render inert and follow the board's rule for each type.
- **One primary at a time:**
  - "تشغيل" is primary while the SQL is newer than the last run, before the first run, and after a failed run. Otherwise "حفظ البطاقة" is primary whenever there are unsaved changes.
  - Save is never silently blocked. It is disabled only while the title or the SQL is empty, and the note says why.
  - While the SQL is stale, the preview stamp turns warn ("معاينة 09:14، قبل آخر تعديل") and the card body dims to 50%.
- **Phone (760px and below):** one column, in this order:
  1. the preview tabs with one shared run button for the chart and the rows
  2. the settings
  3. the SQL, folded behind "عرض الاستعلام" or "إخفاء الاستعلام" with its line count

  Cancel, Save, and the note sit in a sticky bottom bar. The size line adds how the card renders on the phone.

### Question builder
The same builder handles questions and dashboard cards on MySQL and MariaDB. Start with the data, read the result and open SQL when needed. A saved SQL question keeps its text editor.
- **Desk:** three parts, no page scroll above 760px. The side panel at inline-start (304px, 272px at 1240px and below), the four rows, and the answer under them on the stage. The name, the folder, "إلغاء" and "حفظ السؤال" stay in the head.
- **Side panel:** two tabs, "الأعمدة" and "الشكل". The second holds the display settings, so opening them never hides the question or its answer.
- **Start:** a page of its own in place of the desk: "من أي جدول تبدأ؟", a search, then one row per table: its name, up to six of its column names, and its row count. Under them up to three ready questions, "ابدأ من سؤال محفوظ" and "اكتب SQL بنفسك". The database select is on this page and at the head of the side panel.
- **Column shelf** ("الأعمدة"): the table's name with "غيّر الجدول", a column search, then the table's columns, and after them each linked table's columns under its name, joined or not. A column shows its type glyph, the admin's name with the original in code, and a dot when the question uses it. Pressing a column opens a menu of what it does, by name (مجموع، متوسط، قسّم حسب، احصر في، رتّب), and a choice applies at once; a condition opens its editor. A column can also be dragged to a row: the rows that take it say so while it moves, and one that does not says why. Picking a column of a linked table joins it. At the foot: "عمود محسوب" and "اربط جدولاً". On phones the shelf is one sideways strip above the rows, with "كل الأعمدة" opening it as a sheet.
- **Rows:** "احسب", "قسّم حسب", "احصر في", "رتّب", two by two above 1060px of desk and one under another below it. Each holds its pills and one add button. With nothing in "احسب" and "قسّم حسب" the answer is the rows as they are, and "احسب" holds the pill of the columns shown. The limit is the last pill of "رتّب".
- **Tools line:** between the rows and the answer: undo, redo, the suggested shapes as named buttons, "كل الأشكال" (the "الشكل" tab), "عرض SQL", the last run and "تشغيل".
- **More:** the question's filters, the rows behind a clicked mark, a next stage and a preview of a step stay reachable from the tools line's "المزيد", each by name.
- **Leaving:** "إلغاء", a crumb or the browser's back with unsaved changes asks once, "تخرج بلا حفظ؟", with "ابقَ" and "اخرج بلا حفظ".
- **Pills:** each choice is a button, 36px tall (44px on phones), on the `bg` colour with a 1px seam border and 8px corners.
  - Raw table and column names are JetBrains Mono, LTR and isolated. The joining words between them ("هو", "في", "من فلتر", "مجموع") are Arabic in muted text.
  - **Names the admin wrote** (PROJECT_PLAN 2.23) show in the UI face with the original beside them in code. One function picks what to show, so a pill, a picker row, and the explorer agree. SQL keeps the original name. The result table can have local display names.
  - A column from a joined table carries its table ("customers.city"); a base-table column does not.
  - Hover and the linked state fill with the raised panel and a strong seam. The pill whose editor is open takes the inset accent ring.
  - A pill is removed from inside its editor ("إزالة"), never by a small "×" on the pill.
- **Result names:** measures and breakdowns get a default result name in English snake case (`sum_total`, `month`), which the person may rename, in Arabic too.
- **Type marks:** every column in a picker carries a 14px drawn icon and an Arabic type word: نص، رقم، تاريخ، JSON، غير ذلك. There is no "نعم أو لا" type: the schema does not tell `TINYINT(1)` from `TINYINT`, so it reads as a number. `JSON` and other types take only empty and not empty.
- **Pickers and editors** use a strong seam, 10px corners and a width of 24rem or 25.5rem on wide screens. Join comparisons have 34rem and stage samples can grow to 52rem.
  - A small pointer connects the panel to its trigger. Open below or above when there is room, beside the trigger on short screens, and centred if no side fits. Reposition on resize and outside scroll. Keep the panel within the viewport. It rises 4px over 180ms and lives in `body` outside the card form.
  - Keep the title, search and actions accessible while the list scrolls. Rows grow to fit every line, including long identifiers. Keep the search field in place as the list filters.
  - Phones use a bottom sheet, 18px top corners, rows at least 44px high and a scrim. Name fields wrap the displayed identifier and reserve space at the inline end for a chevron.
  - On phones the question and display switch fills one row. The database and its label share the next. Allow the query tabs to wrap their text so all three remain reachable on narrow screens.
  - Esc and a click outside close it without changing anything, and "تم" or "إزالة" give focus back to the pill. Enter in a field confirms.
  - An editor keeps its own copy of the choice until "تم", so the SQL and the preview change only after a confirmed choice.
  - Its footer has "إزالة" (the danger button) at start and "تم" (primary) at end. A popover is its own region, so its "تم" does not compete with the header's save.
- **Column picker:**
  - A search field over groups: the base table, each joined table ("مربوط"), computed columns, then "من جداول مرتبطة".
  - The related group lists each table that a foreign key reaches but that is not joined yet, headed by its key ("coupons عبر coupon_id"), with its columns indented. Picking one of those columns adds the join and the condition, measure, or breakdown in one step, when its editor says "تم". This is how a person who does not know what a join is still reaches the customer's city from an order.
  - A sum or an average lists only numeric columns, a minimum or maximum numeric and date columns, and a count of different values any column. A breakdown hides JSON columns.
- **Joins:**
  - "ربط جدول" groups suggested tables under the source they join to. Each row shows the table, its original name if renamed, and a left-to-right key pair. The arrow points from the foreign key to the referenced column. Reverse matches warn that rows can repeat.
  - Include both directions from all tables already in the question, each new table once. Search table names, display labels and join keys. Distinguish an empty search from a source that has no suggested joins.
  - "ربط يدوي" opens a separate step with a back button. The user picks the additional table explicitly or starts from an unrelated search result. Pair each table with its own column and show the equality before confirmation. On phones, stack comparison fields in expression order.
  - Choose the side to keep by name and diagram. Keep the source by default, keep matches alone, or keep all rows from the added table. Each alternative explains how it treats missing rows.
  - Each pair shows the source column, comparison and added column in reading order. Equality is the default. All pairs must hold. Up to nine more pairs allow ranges and compound keys.
  - The join check runs on demand. It compares the preserved side, the outer join and matching pairs before later filters. It reports extra rows and offers a sample of unmatched rows. A potential repeat offers a distinct count when the base has a single key.
  - Removing a join removes its dependent joins and choices.
- **More analysis**
  - Start from a saved question using the table chooser. Search by title within the database, then confirm the independent copy. Only editable builder definitions without filter bindings qualify.
  - Continue from a result for up to five stages. The next stage reads the preceding query with its joins, groups, sorting and limit. Returning to a previous stage is undoable.
  - A new numeric field offers the four basic operations and a percentage discount, using another field or a fixed number. Leave expression editing available. A field added to ungrouped rows joins the projection when it fits.
  - Standard deviation joins the numeric measures. Show summary options for a single numeric or date grouping. Numeric ranges show the lower bound. Cumulative sums and counts follow the grouping order.
- **Working with results**
  - Preview up to ten rows at a step without changing the question. Fold the steps to give the result more space. Undo and redo retain the last thirty changes to the question definition.
  - Select a text cell in a row query to filter by the stored value, count by that field or edit its display. In a supported chart with a single grouping, select a mark to inspect up to 100 underlying rows and return to the summary.
  - Keep the menu chevron beside the header text and leave the resize handle at the opposite edge. Select the header to rename, reorder or hide the field, set its width or label sampled values. Show originals for comparison. Labels belong to this question or card. SQL, filters, raw exports and click targets keep the source values.
  - ID fields start compact. Select a key as text. Drag a separator or use its arrow keys to set a width between 64 and 420px. Double-click restores automatic sizing.
- **Conditions by column type:**
  - *Text:* هو، ليس (several values, entered as chips with Enter)، يحتوي، يبدأ بـ، فارغ، غير فارغ. Values compare as stored; the field says so. "ليس" keeps rows where the column is empty (NULL), as Metabase does.
  - *Number:* يساوي، لا يساوي (several values)، أكبر من، أكبر من أو يساوي، أصغر من، أصغر من أو يساوي، بين، فارغ، غير فارغ.
  - *Date:* فترة، بين تاريخين، في يوم، قبل، بعد، فارغ، غير فارغ. The nine period buttons (اليوم، أمس، آخر 7 أيام، آخر 30 يوماً، آخر 90 يوماً، هذا الشهر، الشهر الماضي، آخر 12 شهراً، هذه السنة) are written as one general period (`last`: a unit, a count, and whether the running unit is the first of them), and "فترة أخرى" writes any count of days, months, quarters, or years. A period moves with the days and counts from the database's date. "آخر N أيام" is today and the N − 1 days before it, as in `find.md`; "آخر 12 شهراً" is this month and the 11 before it.
  - *Other types:* فارغ، غير فارغ.
  - *Value source:* a segmented "قيمة ثابتة / من فلتر اللوحة" heads the editor of a condition when the dashboard has a filter the column can read.
    - A text or number column picks one filter by its label.
    - A date column uses the "من" and "إلى" pair (either one alone is enough), or one date filter that picks a month.
    - The pill shows a funnel icon and "من فلتر المدينة".
    - The editor says that the condition is skipped when the viewer picks no value. The `{{name}}` syntax shows only in the generated SQL.
  - *Existing values:* in a text condition, a "القيم الموجودة" button reads the column's distinct values on demand (one query, 200 values at most) as a checklist; nothing is read until it is pressed, and the lists of the last 20 columns are kept in the editor.
  - Every field checks its text as the server does (no backtick, `{{ }}`, `[[ ]]`, or backslash in a value; no `%` or `_` in a search; real dates from year 1 to 9999), and "تم" waits until the condition is valid.
- **Summary:**
  - Measures: عدد الصفوف، عدد القيم المختلفة في، مجموع، متوسط، أصغر قيمة في، أكبر قيمة في. A measure's editor holds the function, the column, and "الاسم في النتيجة".
  - Breakdowns by a column, or by a date at يوم، أسبوع، شهر، ربع، سنة (a segmented control, month by default). The week starts on Sunday.
  - The first date breakdown also adds a sort on it, ascending, as a visible pill.
  - Removing a measure or a breakdown removes the sort that used its name. One summary stage only: no question on a question.
- **Computed column:** a name, a one-row SQL expression (`` `orders`.`total` - `orders`.`discount` ``), and its type (number, text, or date), written by someone who knows SQL.
  - Everyone else sees a pill with its name and "عمود محسوب", and uses it in conditions and measures like any column, listed under "أعمدة محسوبة" in the picker. Its type decides the operations of its conditions.
  - The editor refuses `;`, `--`, `/*`, and `SELECT`; everything else is left to the guard when the query runs.
- **Generated SQL:** the toolbar reveals a folded, read-only SQL block titled "SQL المولَّد" with "يكتبه المنشئ، للقراءة".
  - The toolbar keeps the run status and "تشغيل" visible when SQL is folded. "تحرير SQL" sits beside the expanded title. Its footnote reads "مرّر المؤشر على أي اختيار في السؤال ليظهر سطره هنا".
  - Every name is between backticks. The block fits its lines up to 236px (resizable) on desktop, and folds behind "عرض الاستعلام" with its line count on phones, as in the editor.
- **The pill-to-SQL link (signature):**
  - Hovering or focusing a pill washes the SQL lines it wrote with the accent wash, and hovering a SQL line lights its pill.
  - When a choice changes, its new lines wash once over 1.4s.
  - Reduced motion keeps the wash on hover and drops the fade.
- **Preview:** the builder reruns the preview by itself after a confirmed change, under the contract's limits, because every preview is a query on the card's database (PROJECT_PLAN 2.23).
  - **When:** after "تم", a picked column, or a picked table, once 400ms pass with no other change, so a run of choices is one request. It never runs on a keystroke.
  - **One at a time:** cancelling in the browser does not stop the query in MySQL, so no request is sent while one is open. A change during a run waits for it, and then only the newest is sent.
  - **No repeats:** a text equal to the last successful preview is not sent. A change of type or size does not change the text.
  - **Big tables:** over about a million rows in the question's tables together, or with a view among them, the preview does not run by itself. "تشغيل" becomes primary and a line under the SQL says why.
  - **Rows:** a question with no summary previews its first 100 rows, and the card's stamp says "أول 100 صف". The saved SQL is not changed.
  - The meta reads "تحدّثت وحدها 09:14، 12 صفاً". "تشغيل" stays as a secondary button to refresh and always sends.
  - A SQL card keeps the manual run and the editor's one-primary rule.
- **Suggested type:**
  - The rule follows the summary's shape:
    - a date breakdown suggests خطي
    - a text or number breakdown suggests أعمدة
    - one measure and no breakdown suggests مؤشر
    - two breakdowns, several measures with no breakdown, or no summary, suggest جدول
  - Until the person picks a type, the suggestion is applied, and "العرض" says why ("اختير خطي لأن التلخيص مقسّم بتاريخ").
  - After they pick, the line reads "المقترح: أعمدة" with "استعمله", and nothing changes on its own. A saved card has been picked already.
  - The x axis follows the first breakdown, the values the first measure, and amounts the money measures (sums, averages, minimums, and maximums of `DECIMAL` columns and of computed numbers).
- **Moving to SQL:**
  - "تحرير SQL", or typing in the read-only block, opens an inline warning band above the SQL. It uses the warn colour at 55% for its border and 7% for its fill, with a warning glyph: "تحرير النص يفصل البطاقة عن المنشئ. بعد الحفظ تبقى استعلام SQL فقط، ولا تُفتح في المنشئ مرة أخرى."
  - The band's buttons are "البقاء في المنشئ" and "فصل وتحرير SQL". It is not a modal.
  - After detaching:
    - the column loses the switch and shows the display groups
    - the SQL becomes editable, with the manual run
    - the note reads "مفصولة عن المنشئ، لم تُحفظ بعد"
    - the footnote offers "رجوع إلى المنشئ"
  - Until the card is saved, "رجوع إلى المنشئ" throws away the hand edits and restores the question. Saving sends no definition, so the card is a plain SQL card and carries no mark of where it came from.
- **From the table explorer:**
  - The table header gains "سؤال من هذا الجدول" (secondary, before "تصدير CSV"), for admins, on MySQL databases.
  - It opens `/editor/new?project=&table=`: a new card in the builder, the table chosen, and no summary, so the preview shows the table's rows.
  - The breadcrumb reads "مستعرض الجداول / orders". A required "اللوحة" select sits beside the title, warn-bordered until chosen. Save stays disabled with the note "اختر اللوحة التي تُحفظ فيها البطاقة", and the size line says to choose a dashboard to see the neighbours. Cancel goes back to the table.
- **States:**
  - *Loading the schema:* each step shows skeleton bars, the pickers stay closed, and the meta reads "جارٍ قراءة الجداول". The schema and the admin's names are read together once for each opening of the editor and kept for five minutes.
  - *Schema error:* the cause with "إعادة المحاولة" in place of the steps.
  - *Running:* the editor's card skeleton.
  - *Database error:* the cause in one Arabic sentence under the SQL, with the next step ("انتهت مهلة قاعدة البيانات بعد 30 ثانية قبل أن تُرجع النتيجة. ضيّق الفترة في الشروط، أو أزل ربط جدول لا تحتاجه، ثم أعد التشغيل."). "تشغيل" becomes primary, and the card offers "إعادة المحاولة". No machine code (the Editor-Only SQL Rule).
  - *No rows:* "لا صفوف تطابق الشروط. جرّب فترة أطول، أو أزل شرطاً من السؤال."
  - *No foreign keys:* "ربط جدول" shows no count. The data step says the table has no foreign keys and nothing points to it, and offers the manual join.
  - *Definition out of step with the schema or the dashboard:*
    - A pill whose table, column, or dashboard filter is gone turns coral: its name is struck through and it reads "حُذف".
    - The step explains it in coral ("العمود channel لم يعد في orders، فلا يعمل السؤال. أزل الشرط أو اختر له عموداً آخر.").
    - The line in the SQL takes the wavy coral underline, the card says the question cannot run, and "تشغيل" and save are disabled until it is fixed. The server checks neither the schema nor the filters, since both change after saving.
- **Phone:**
  - Building works on the phone, because the builder is the path for people without SQL, and they use phones as much as desktops.
  - The switch and steps come before the result. SQL starts folded and can be expanded above the result.
  - Pickers and editors are bottom sheets, and pills and rows grow to 44px. Cancel and save stay in the sticky bottom bar.
- **Who** — Editors with permission to build on the database. Appearance-only access keeps the question closed.

### Card editor (update)
- The SQL block in a builder card is read-only and carries the builder's title, as above. Typing in it, or "تحرير SQL", opens the warning band instead of editing.
- The switch "السؤال / العرض" sits in the builder toolbar for both questions and cards.
- The "one primary at a time" rule gains a builder clause: a builder card has no stale SQL, so "حفظ البطاقة" is primary whenever there are unsaved changes and the last run did not fail. "تشغيل" is primary after a failed run, and before the first run when the preview does not run by itself. A question that cannot run holds both back and the note says why.

### Matching Metabase layouts

Settings → Metabase layouts starts with all dashboards. A dashboard’s actions menu opens the same screen scoped to that dashboard, with a link to switch to all. Only administrators see these actions. The first option reads one layout bundle or a selection of dashboard JSON files. Selecting files starts a preview. Only names, card text, chart types, identifiers and grid fields are submitted. A disclosure opens the direct connection form and makes the scope explicit before sending the read-only key. The key field clears on submission.

When card lists differ, the summary shows the matched count and counts for each side with extra cards. Expand the dashboard to see the names grouped by source, even if the dashboard is unchanged or skipped. Only shared cards take positions from Metabase. Cards found only in Mijhar keep their saved rectangles. A missing local position, a collision, ambiguous matches or no shared cards prevent selection of that dashboard.

The review separates ready, unchanged and skipped dashboards. All ready dashboards start selected. Each can be excluded or expanded to inspect a 24-column miniature by tab with current and proposed positions and sizes below it. Column 1 follows the dashboard’s reading direction. Heights map to one, two or three rows. A heading must span the grid. The apply button shows the selected count. A stale review requires a fresh preview.

### Arrange mode
A builder places a tab's cards on the board itself: each card's column and row, its width (1 to 24 units) and its height (1 to 3 rows). The approved reference is `docs/design/arrange-comp.html`; where it differs from this section (the board shape switch, the conflict choice, the sidebar), this section holds.

- **On the dashboard:** "ترتيب" next to "تعديل" opens layout editing for builders on unlocked boards. The URL, open tab, filters, workspace navigation and board width stay in place. A history entry makes Back leave editing. The sticky header keeps undo, cancel and save in reach. Selecting a card replaces the drag hint with width and height selectors, retaining any custom width. On phones the same button opens the tap map and bottom actions. The desktop map stays unmounted while editing directly.
- **Full map:** "ترتيب البطاقات" in the dashboard's "…" menu. It stays on an empty board, where the mode says to add a card first and links to a new one. The mode has its own address (`/dashboards/:id/arrange`), so Back leaves it.
- **Focus in the full map:** as in the card editor, the sidebar leaves the screen. The filter bar and the tab strip are hidden: the mode arranges the open tab under the applied filters, and every card keeps its data. Next to the title, a muted 14px "ترتيب البطاقات" (with "تبويب «…»" on a dashboard with tabs) names the mode.
- **Header:** at inline-end the change note ("تغييران غير محفوظين"; "لا تغييرات بعد"), "إلغاء", and "حفظ الترتيب", which is primary only when there is a change and disabled otherwise. The note counts the cards whose place or size changed.
- **Toolbar** (where the filter bar was): a segmented "البيانات | المخطط" switch and a secondary "تراجع" (⌘Z or Ctrl Z, the last 50 changes). At inline-end a muted hint, hidden at 1240px and below.
- **Cards:** each shows a 6-dot grip at the start of its title and a resize corner at block-end inline-end (two nested angles of 2px strokes in a 32px area). Card tools are hidden and the card's content takes no pointer or focus; the whole card is the drag handle. A selected card takes the inset accent ring (the accent border on the spaced board) and its grip and corner turn accent-text.
- **Headings:** a heading is a card of its own in the one grid, as wide as the board and one row high. It moves up and down and cannot be sized.
- **Free cells:** consecutive free units form tap targets up to a quarter board wide at 40% panel over the `bg` colour with a dashed `prev` outline (inset 6px; filling the cell with 18px corners on the spaced board), and one extra empty row follows the last card. With a card selected, a hovered slot takes the accent outline and an 8% wash.
- **Drag:** a press that moves more than 4px. A copy of the card follows the pointer (accent border, 10px corners, 92% opacity, no shadow) with a chip naming the landing place, and the card's own cell becomes the footprint (12% accent wash, inset ring, content at 18%). The target is the cell under the centre of the card's first cell. The board previews the result, displaced cards gliding over 200ms; Esc cancels.
- **Resize:** the corner snaps to whole columns and rows toward inline-end and block-end, with a width label and row count beside it.
- **Placement rule:** a card that a moved or resized card covers looks for room in its own rows, nearest column first (which is how two cards swap), else drops below the card that covered it, and so on down. A row with no card folds away when a change lands, never during a drag. Partial gaps stay.
- **Two clicks** (WCAG 2.5.7): a click selects a card, a click on a free cell (board or map) moves it there, pulled back when it would pass inline-end. The end column previews six widths using proportional bars. "توحيد عرض المؤشرات" matches KPI, gauge and progress widths to the selected indicator in the current tab in one undoable step. A flowing board repacks in order. Manual groups stay anchored around other cards and headings.
- **Keyboard:** every card is a tab stop in reading order, labelled with its column, row, width and height. Space or Enter picks it up (2px inset ring, 7% wash) and drops it; arrows move it one cell and Shift with arrows sizes it (in RTL, ArrowRight goes toward inline-start); Esc returns it. A full-width card ignores sideways arrows and says why. Each change is said in an assertive live region.
- **End column, "خريطة اللوحة"** (360px; 300px at 1240px and below), on the panel: the board at 48px rows with 3px gaps and ruler numbers, each block holding the card's title (two lines per row, never cut inside a word), dragged and clicked like cards; the selected card's title, type, place, size controls and its place on the phone; and the keys.
- **Blueprint ("المخطط"):** the same board and gestures, each card showing its grip and title, its kind's glyph and name, a quiet silhouette, and its width label and row count, with column and row numbers around the board.
- **Save:** both buttons wait and the note reads "جارٍ حفظ الترتيب". Success leaves the mode and shows a green "حُفظ الترتيب" in the title row for 4 seconds. A failure keeps the mode and every change under a banner (55% coral border, 8% wash) with the cause in one sentence and "إعادة المحاولة". When the tab's cards changed meanwhile, the banner offers "إعادة التحميل", which starts over; there is no merge between two admins, and the last save wins.
- **Size changed elsewhere:** the card editor and the card list apply the same placement rule on an arranged tab. The list has no up and down buttons there and points to arrange mode.
- **Phone (760px and below):** no drag. The title, a one-line hint, then the map pinned under the top bar (48px rows, no row ruler, scrolling inside itself past 23dvh), then the cards in phone reading order, each a row of 54px or more with glyph, title and desktop size. Tapping a row selects it and opens the size controls below the map; a tap on a free map cell moves it. A sticky bottom bar holds the note, "تراجع", "إلغاء" and "حفظ الترتيب".
- **Motion:** only the 200ms glide of displaced cards, by `transform`; none with reduced motion.

### Filter values source (dashboard editor)
Each filter of the dashboard editor's filter list carries a source for the values the viewer picks from. The filter's own fields come first: "العنوان الظاهر للمشاهد", "الاسم في SQL" (code, LTR, with the hint "تكتبه البطاقات `{{city}}`"), "نوع القيمة" and "يقبل أكثر من قيمة".
- **The source group:** a segmented control with "يكتبها المشاهد", "قائمة ثابتة", and "من استعلام", and one line under it on what each source means. A filter sends only the source it shows: the fixed values or the query, never both. Switching source keeps what the other sources held until the filter is saved.
  - *Typed by the viewer:* nothing more to set.
  - *Fixed list:* the textarea, one value per line.
  - *Query:*
    - "قاعدة البيانات" is a select, with the note that the query runs on that database, within its limits and timeout. A new query starts on the database the board's first card reads.
    - Then comes the SQL block (132px, resizable, 170px on phones, syntax colours), under a run bar: the last preview time and value count, then "معاينة القيم".
    - The hint under the block states the column rule. It also says the query cannot use dashboard filters such as `{{region}}`.
    - On the question desk a failed run is said once, on the stage where the answer would stand: the cause, whose sentence carries its own next step, and "إعادة المحاولة" as the one primary. The line over the answer then drops "تشغيل". On phones it stands at the top of the stage. For a card, the preview shows the cause in coral under the SQL's preview and says that saving is still allowed, because viewers will see the list's error.
    - Saving with an empty query, or with no database, stops before sending and says why under the block.
- **Preview:** it runs the unsaved SQL through the card editor's preview route, with the database's limits, and never uses the cache. It keeps the first 1,000 values.
  - It first says which column is sent and which is shown, with each column name in LTR code.
  - It then has two tabs: "كما يراها المشاهد" draws the chip and the first rows of the panel inert, with the panel's own rows and footer, and "القيم" shows a table with the columns "يُرسل إلى البطاقات" and "يظهر للمشاهد" (the first 8 rows, then a count of the rest).
  - A result over 1,000 values adds a bordered note: the list keeps the first 1,000 in the query's order, and the admin can narrow the query or switch to a typed field.
  - A result that is not one or two columns shows the same Arabic sentence the viewer would get, and no list.
  - While the SQL is newer than the last preview, the run-bar time turns warn ("آخر معاينة 09:14، قبل آخر تعديل") and the preview dims to 50%.
- **Phone:** the source control stacks its label over the tray, and the form and the preview stay in one column.
- **Workbench:** the editor is the reference comp's three columns: a 300px filter list (260px at 1240px and below), the selected filter's form, and for a query a 420px preview column (340px). On phones the list is a row of 44px items and the rest stacks. The preview button and "حفظ الفلاتر" are never both primary: the preview leads before the first preview, after an edit of the SQL, and after a failure; otherwise save leads while there are unsaved changes. Not built: the sticky bottom bar on phones, and the status note in the header (it sits beside "إلغاء" under the workbench).

### Auth card (first-run setup and sign-in)
One centred card serves both pages, so a second visit looks like the first with fewer fields. No split screen, no illustration. The reference is `docs/design/setup-comp.html`.
- **Card:** 400px wide (full width minus 12px margins on the phone), panel fill, 18px corners, no border, 28px padding (20px on the phone). It sits centred on the frame; the "بواسطة مجهر" credit is 14px muted under it, always visible.
- **Lockup:** the brand at the top at headline size (26px): Mijhar's 30px glyph and wordmark, or a client's square logo at 40px beside the name, or its wide logo alone at 48px tall and up to 240px wide. Then the page headline (26px, 600) and one muted 15px sentence.
- **Fields:** 40px inputs on the `bg` fill, label above, hint or error below at 6px. Email and password inputs are LTR in both languages, the email in JetBrains Mono. The password field carries a 36px show/hide toggle at its physical right (the wrapper is LTR). The toggle has one constant `aria-label` ("إظهار كلمة المرور") and `aria-pressed` carries the state; the label never flips. A revealed password uses JetBrains Mono. Autocomplete is mandatory so password managers work: `username` on the email, `new-password` on setup and in the admin dialog, `current-password` on sign-in. Placeholders use `muted`. A field's hint and error live in its field group; validating on blur changes only that note, never remounts the input, so focus the user just moved is not dropped.
- **One primary button** per card (the sign-in button), full width, 44px. While sending it keeps its place, reads "<verb>…", and takes `aria-disabled` and `aria-busy` (never `disabled`, so it stays focusable).
- **Divider and OIDC button:** when `/auth/methods` says `oidc`, a divider with "أو" and a secondary full-width button sit under the form. The password form is always shown.
- **Errors speak once:** a single alert block above the button (coral icon, bold sentence, one plain follow-up line), `role="alert"`. Field errors (bad email, blank name, password length) sit under their field with the same icon and colour. A failed setup submit moves focus to the first invalid field in form order, the password field included.
- **States:** a skeleton card while `/auth/methods` loads; "could not reach the server" with a retry button on failure; setup already done (also the server's 404) shows a card with a link to sign-in. `/auth/methods` is asked once per visit; `setup: true` sends the sign-in page to setup.

### Auth rules
**The Same-Answer Rule.** A wrong email, a disabled account, an account without a password, and a wrong password show one sentence and mark no single field, mirroring the server's identical 401.

**The Lock-Only-the-Button Rule.** Too many attempts disables the primary button only. The fields and the OIDC button stay usable, because the lock is per email and the user may have mistyped it. The alert gives a mm:ss countdown from `Retry-After` in figures (the whole 15 minutes when the header is absent). The clock is `aria-hidden`; the whole minutes are written once for screen readers, so the live region never re-announces each second. Enter does nothing while locked. At zero the alert goes, the button re-enables, and the typed email stays. A `503 server_busy` relabels the button "أعد المحاولة".

**The Password-Length Rule.** The hint "10 to 128 characters" and an `n/128` counter stay visible beside any length error. Length counts characters (code points), as the server does. No strength meter, no composition rules, no confirm field.

**The Session-Consequence Rule.** Any action that ends sessions says so before the button: for another user "signed out of every device, signs in with the new password"; for the admin's own account "signed out of your other devices, this session stays". The row then shows a green check line with the same fact.

**The Plural-Minutes Rule.** Minutes use the language's plural forms, not a hand-built switch: Arabic "دقيقة" (1), "دقيقتين" (2, written after "بعد"), "3 دقائق" to "10 دقائق", "11 دقيقة"; English "1 minute", "n minutes".

### Set-password dialog (Users screen)
- **Password column** between Status and Actions: a dot and a word ("معيّنة" with the up dot, "غير معيّنة" with the muted dot), never colour alone. The row action is "تعيين كلمة مرور" (or "تغيير كلمة المرور" when one exists), a secondary button in the wrapping row of "تعطيل"; the admin may set their own password.
- **Dialog:** a native modal `<dialog>`, 440px on a `brightness(.5)` scrim, a real `<form>` (Enter saves). Title, the user's name and email (code), the password field with quiet "توليد كلمة" (and "نسخ" once generated) in the label row, the length hint and counter, the session line, then "حفظ كلمة المرور" (primary) and "إلغاء". A generated password (20 characters in four hyphen-joined groups, from an unambiguous alphabet, via `crypto.getRandomValues`) is shown unmasked with "copy it now, it is not shown again".
- **Focus:** the trap holds in every state. Tab from outside the dialog (focus dropped by a disabled control) goes to the first control, Shift+Tab to the last. Closing returns focus to the row button that opened it.
- **While saving:** the input is read-only (not disabled) and focus rests on the Save button, which is `aria-disabled` and still focusable. Esc and "إلغاء" are ignored until the request ends, so a closed dialog can never report a success the user did not see. A failure shows an alert in the dialog and the button reads "إعادة المحاولة".
- **Phone:** the dialog is a bottom sheet (18px top corners) with full-width 44px buttons, the primary at the bottom within thumb reach and "إلغاء" above it.

### Card download
The card's file is one button with a menu, not one button per format.

- **Button:** the 32px icon button after refresh, `aria-label` "تنزيل نتائج البطاقة", `aria-haspopup="menu"`. It is disabled and named "جارٍ التصدير" while a file is being prepared, and keeps the tools on show on KPI and bar cells until it is done.
- **Menu:** a native popover, 248px wide on the raised panel with a strong-seam border and 10px corners, under the button with their inline-end edges lined up (above it when the screen ends first). It is headed "تنزيل نتائج البطاقة" in 14px muted, then one 44px row per format: the 16px download glyph, the format's name in the Latin of IBM Plex Sans Arabic, and its extension in small muted code at inline-end (`.csv`, `.pdf`). Focus enters on the first row; the arrow keys move through the rows and wrap; Escape closes it and returns focus to the button. A further format is one more row.
- **Receipt:** a line right under the card header, 14px ink-2, a 16px glyph at inline-start. The card grows by this one line and nothing is covered. *Running:* a turning glyph and "جارٍ تجهيز PDF…", with "إلغاء" for a PDF (a CSV cannot be stopped once the browser has it). *Done:* an up-green check and "نُزّل «الإيرادات اليومية.pdf»", which leaves after 4 seconds. *Cut:* a warn triangle and the cut sentence ("تم تصدير أول 5,000 صف فقط. الملف لا يحوي بقية الصفوف.") with "إغلاق"; it stays, because the file exists and is incomplete. *Failed:* a coral triangle, the cause in the card's own error sentence, and "إعادة المحاولة". A card the viewer may not read has no download button, as it has no refresh.

### Result copy and download
Whoever writes a question or SQL, or opens a saved question, takes its result with two buttons side by side: secondary, with a glyph and a word, 40px tall and 44px on phones. They are off until there is a result.

- **"نسخ"** puts the shown rows and their column names on the clipboard and runs no query. When the screen holds the first rows only, the button says so ("نسخ أول 100 صف"). A toast confirms the count ("نُسخ 100 صف"). When the browser refuses, a coral line says to download the file.
- **"تنزيل"** opens the card's menu under a word and a chevron: Excel, CSV and JSON, 44px rows. It is headed by what the file holds, "كل الصفوف، حتى الحد المسموح", since the screen may hold fewer.
- **A pivot in levels** has the download alone: its rows hold every total beside what it adds up, so a pasted column would count twice.
- **Receipt:** the card's own line, under the question's header or under the preview's tab row. Here the sentence wraps instead of being cut, any format can be cancelled, and its button has a 44px target on phones. "إعادة المحاولة" takes what is on the screen now.
- **Focus** stays on "تنزيل" while a file is prepared (`aria-disabled`, not `disabled`), and returns to it from the receipt's "إلغاء", "إغلاق" and "إعادة المحاولة".
- **Phones:** the two buttons wrap as a pair, except below 360px. In the SQL editor "تشغيل" comes first in the row.

### Panels and sheets
Export and the public link share one container; the share panel is 440px wide where the export panel is 380px.

- **Popover (above 760px):** 380px wide on the raised panel, strong-seam border, 10px corners, no shadow. It opens 6px under its button with their inline-end edges lined up. It is non-modal: Escape, a click outside, or its own "إلغاء" closes it, and focus returns to the button.
- **Head:** the Title (18px, 600) and a 14px muted line with the dashboard's name. Body padding is 12px 16px 16px with 14px between blocks.
- **Sheet (760px and below):** the same content as a bottom sheet over a scrim (`backdrop-filter: brightness(.5)`, the same pixels as a 50% black without a colour outside this file): up to 86vh, 18px top corners, a strong-seam border, a grab handle, and a 40px close button at inline-end. Buttons are 44px, and so are segmented options.

### Dashboard export
- Every viewer has the export button in the dashboard title row. The chevron disappears on phones, where direct copy uses a labelled icon.
- **Panel:** *Format* is a full-width segmented control with one line under it saying what it makes (PDF: "صفحات A4 عرضية بعنوان اللوحة والفلاتر ووقت التصدير. يجهّزها المتصفح وتُنزَّل ملفاً جاهزاً."). *Scope* appears only when the dashboard has tabs: "كل التبويبات | التبويب المفتوح", all tabs by default. A summary list under a seam holds the cards ("12 بطاقة استعلام في 3 تبويبات", or "7 بطاقات استعلام في «نظرة عامة»"), the filters as one line (muted name, then value), and what preparing does ("تعمل البطاقات التي لم تُفتح بعد، ثم تُرتَّب الصفحات."). The primary "تصدير PDF" and "إلغاء" close it.
- **Rules:** the filters are the applied ones, so a value typed and not yet applied is not in the file. Cards of tabs that were never opened run through the same run endpoint, permissions, limits and cache as any card, a few at a time. A card the viewer may not read is left out of the data and named by the strip. The button is disabled, with "لا بطاقات في هذا النطاق", when the scope holds no card.
- **Receipt strip:** a strip under the title row, 14px below it, across the main column: panel colour, strong-seam border, 10px corners, 10px 14px padding; a glyph at inline-start, the title (15px, 500), the detail (14px muted), and 36px secondary buttons at inline-end. It is `role="status"`, and `role="alert"` when it fails. It sticks to the top of the main column; on phones it is a fixed bar 10px from the bottom with 40px buttons in a row of their own. *Running:* a turning glyph, "جارٍ تجهيز PDF للوحة", "7 من 12 بطاقة · البطاقات التي لم تُفتح بعد تعمل الآن" with the counts, and a 4px track in the grid colour with an ink-2 fill (`role="progressbar"`); the accent is not used, because the strip is not data. Action: "إلغاء", which stops the requests in flight. *Ready:* an up-green check, "نُزّل «مبيعات الشهر.pdf»", and the pages, the cards and the filters; action "إغلاق". *Partial:* a warn triangle, "نُزّل الملف، لكنه **ناقص**" with the word in warn 600, and one row per loss (the card's name and the cause); actions "إعادة التجهيز" and "إغلاق". *Failed:* a coral triangle, "**تعذّر** تجهيز PDF" with the first word in coral 600, the cause in one Arabic sentence, "إعادة المحاولة" and "إغلاق". Never a clean success for a file that lost something: the strip stays until it is closed or a new export replaces it, and leaving the page drops it.

### The PDF page
The file is made in the browser (takumi-pdf, loaded only when "PDF" is first pressed) and downloaded as a real PDF: text stays text, so it selects, searches and copies.

- **Page:** A4 landscape, 34px margins at the top and 38px at the sides, 50px at the foot for the footer. The light palette always, because it is printed, whatever theme the screen is in. The faces are the screen's: Alyamama for Arabic and every figure, IBM Plex Sans Arabic for Latin, JetBrains Mono for code.
- **Header (the first page of each tab):** the dashboard title (24px 700), under it the tab's name (16px 600, ink-2) when the dashboard has tabs, then "الفلاتر المطبّقة:" with each applied name in muted and its value, at 12.5px. At inline-end: "صُدِّر الأربعاء 9 ديسمبر 2026، 14:52", "بواسطة …" and "آخر تحديث" with its time, in muted. The pages after it carry one line: the title and the tab.
- **Board:** the board's grid and shape: 24 units, rows of 174px (the printed page's own, sized to its smaller type), the same card sizes, filled in the order of the board. Each tab's lead card is on the field. Every card draws as on screen without its tools. Charts are Chart.js drawn into a 2x image with no animation; a pie has a selectable total and caption in its centre. Its key goes below the ring on narrow cards and beside it on wider ones. Fit rows between 18 and 22px, keeping the combined slice visible. If the full key does not fit, show a note and print the complete breakdown on the following pages under the same tab and card titles. A table prints the rows its card has room for, with a muted line under it ("تظهر أول 9 من 222. الملف الكامل في CSV."). A card that failed shows its cause in its cell and nothing else. A text card keeps its marks; a link is written out with its address.
- **Footer:** "بواسطة مجهر" at inline-start and the page ("1 من 5") at inline-end, on every page.
- **Page breaks:** a card is never cut between pages: one that does not fit moves whole to the next page. Each tab starts a new page. A heading card moves to the next page with the card after it.
- **A card's own PDF:** the same page with the card's title as the header and the card across the full width. A table continues across pages with its header row repeated, for every row its run returned.
- **Reading order:** any run without Arabic in it (a date, a code, a time, a figure) is isolated left to right, because the PDF engine turns "2026-12-06" into "06-12-2026" inside an Arabic line otherwise.

### Public link: the share panel
For admins only; the button and the tag sit in the dashboard header, and the panel uses the container of Panels and sheets at 440px.

- **Header:** after "تصدير" an admin has "رابط عام", a 40px secondary button with a globe glyph. When the dashboard has at least one link, a 22px outlined tag beside the title (14px globe, ink-2 text: "رابط عام واحد", "رابطان عامان", "3 روابط عامة") opens the same panel. Viewers see neither.
- **One body at a time:** the panel shows the link just made, else the dashboard's links, else the way to make the first. "رابط جديد بالفلاتر الحالية" opens the create body again. A dashboard with no query card has nothing to share: the primary stays off beside "اللوحة بلا بطاقات استعلام، فلا شيء فيها يُشارَك."
- **Create:** an amber block with a triangle and words, never colour alone. Its title is "يفتح هذا الرابط اللوحة لأي شخص يملكه", and it says there is no sign-in and no permission check, how many query cards and tabs open, how many of the cards are tables ("منها جدول واحد يعرض صفوفاً حقيقية", because a table shows real rows), and which data sources they read, by name and in the board's order: "من مصدري بيانات: المتجر الإلكتروني والمستودع، حتى لو لم تكن لمن يفتحه صلاحية عليهما." A source whose name is not known is counted, so the sentence never shows fewer sources than there are. Then "البيانات حيّة: كل من يفتح الرابط يرى آخر بيانات. والرابط لا ينتهي حتى تلغيه." Then three 16px-glyph lines on what the visitor gets (a read-only board with its tabs, filters fixed to what is on screen, no tree, tools, export or project names). The confirmation box "أفهم أن أي شخص يملك الرابط سيرى هذه البيانات" starts empty every time the panel opens, and the primary "إنشاء الرابط العام" stays off until it is ticked, with "علّم المربع أولاً لتنشئ الرابط." beside it. A failure is a coral block above the warning: "تعذّر إنشاء الرابط. لم يُنشأ شيء، فلا رابط يعمل الآن."; a full dashboard says so in the limit's own sentence.
- **Ready:** the server keeps only a hash of the token, so this is the one place the link exists. A check and "تم إنشاء الرابط العام"; a read-only LTR code field with the primary "نسخ الرابط" (it becomes a check and "نُسخ" for 3 seconds, and a `role="status"` line says so); an amber line "انسخه الآن: لن يظهر مرة أخرى. إن أضعته فألغه وأنشئ غيره."; the fixed filters as chips; "تم". A click outside does not close the panel while the link is on screen, because closing loses it for good; Escape and "تم" do, and closing drops the token from memory.
- **List:** headed "الروابط العامة لهذه اللوحة". A row has no address, copy or open action. It holds the fixed filters as 36px chips, "أنشأه بدر العمري، 2 ديسمبر 10:00 · فُتح قبل ساعتين" (or "لم يُفتح بعد") in 14px muted, and a ghost coral "إلغاء الرابط" (40px). Below the rows: "رابط جديد بالفلاتر الحالية" and the link "كل الروابط العامة في الإدارة".
- **Revoking:** the row opens a confirmation inside itself (a seam-bordered group on the `bg` colour): "إلغاء هذا الرابط؟ يتوقف فوراً. من يفتحه بعد الآن يرى صفحة تقول إنه لم يعد يعمل، والروابط الأخرى لا تتأثر." with the danger "إلغاء الرابط" and "تراجع". Focus lands on "تراجع", never on the button that revokes. Escape asks nothing further and leaves the row as it was. A failure adds "تعذّر إلغاء الرابط. ما زال يعمل. حاول مرة أخرى." in coral. On success the row closes over 160ms and a `role="status"` line says the link was revoked.
- **States:** loading is four skeleton lines; an error is a coral block ("تعذّر تحميل الروابط") with "إعادة المحاولة"; empty is the create body.
- **Focus:** the first harmless control of each body (the box, the copy button, "رابط جديد"), never a destructive one. Escape closes the panel and returns focus to the button.

### Public links list (Admin)
- **Page:** "الروابط العامة" with "روابط تفتح لوحة لأي شخص يملكها بلا تسجيل دخول. ألغِ ما لم تعد تحتاجه." At inline-end the time the list was read and a refresh icon button. Until the admin sidebar gains the entry, the page is reached from the share panel and from the dashboards list in Admin.
- **Toolbar:** a segmented control "كل الروابط | لم تُفتح منذ 30 يوماً" with counts (`aria-pressed`), and a muted count line ("رابطان عامان على لوحة واحدة"). A stale link is one last opened, or created when never opened, 30 days ago or more. The address holds `?filter=stale`.
- **Table:** an 18px-cornered panel with the data table's header and row rules: the dashboard (title 600, "المشروع › المجلد" in 14px muted, a link to the dashboard), the fixed filters as one line with each pair kept whole (a filter is named by its variable name here, because a link does not keep the dashboard's titles), the creator, the date with its time and the age under it, and the last open ("لم يُفتح بعد", or "لم يُفتح قط" once it is 30 days old, or its age). A stale link adds an amber dot and "لم يُفتح منذ أكثر من 30 يوماً". The action is the ghost coral "إلغاء الرابط". There is no copy or open action.
- **Revoking:** the row takes the raised panel and a full-width confirmation row opens under it with the same text, buttons and focus rule as in the panel. Escape closes it and returns focus to the row's "إلغاء الرابط". The row fades over 160ms on success.
- **Phones:** the table keeps its first and last cells: the first stacks the dashboard, the path, the filters and "من · متى · آخر فتح", and the action is 40px.
- **States:** loading (four skeleton rows in the table's shape), empty ("لا روابط عامة مفتوحة" with a check, and where links are made), empty under the stale filter ("لا روابط راكدة" with "عرض كل الروابط"), error ("تعذّر تحميل الروابط العامة" with "إعادة المحاولة").

### The public page
The page at `/p/<token>`, outside the sign-in guard, in its own chunk. It reads no session and no saved preference.

- **Shell:** no tree. A sticky 48px bar (52px on phones) with the organization's brand (not a link; the Top bar's rules) at inline-start and a 22px outlined tag "عرض عام للقراءة فقط" with an eye glyph at inline-end. No project switcher, search, theme toggle or account. The foot carries "بواسطة مجهر" at inline-end, pinned to the bottom of the screen.
- **Theme:** the visitor's system theme, dark when the system says nothing. A theme saved in this browser for the signed-in app is not read.
- **Header:** the dashboard's title and description. No breadcrumb, because project and folder names stay private, and no copy-link button: the address is the link.
- **Fixed filters:** one line under the title, "الفلاتر مثبّتة من صاحب الرابط:", then 36px chips with a 14px lock glyph (the name in muted, its value in ink). They have no chevron and no hover, so they do not read as controls. A filter the owner never titled reads "فلتر", never its variable name.
- **Tabs and board:** the tab strip works as on the dashboard and the address holds `?tab=<id>` and nothing else: a filter value written into it changes nothing. The board is the board's own cells without tools: no edit, refresh or download, and the marks of a chart or a table do nothing (no pointer, no tab stop, no menu). Only the open tab's cards run.
- **Card states:** the four states as usual. A failed card reads "تعذّر تحميل هذه البطاقة. جرّب مرة أخرى بعد قليل." with "إعادة المحاولة", and never a cause, never "فتح في المحرر". A card refused for rate or load says so in its own sentence ("الخادم مشغول الآن. أعد المحاولة بعد لحظات.").
- **Page states:** loading (the title, three chips, three tabs and the board's cells as skeletons) and error ("تعذّر فتح اللوحة" with "إعادة المحاولة").

### The page behind a dead link
One page for a revoked link, a link that never existed and a deleted dashboard, so it reveals nothing. A 440px panel centred in the bare shell: a crossed-link glyph, "هذا الرابط لم يعد يعمل", "أُلغي الرابط، أو حُذفت اللوحة. اطلب رابطاً جديداً من الشخص الذي أرسله لك.", and a quiet "لديك حساب؟ سجّل الدخول" that loads the sign-in page afresh. It has no retry, because nothing changes by trying again.

### Alerts
An alert watches one number on one card and emails its recipients when a condition on it becomes true (owner, PROJECT_PLAN 2.25). Only admins make and manage alerts; recipients are Mijhar users who may open the card's folder. The screens are the dashboard world unchanged: panels, 1px seams, no shadows, one accent. "جرّب الحد" (14 runs), the "back to normal" email, quiet hours and the ready-made period filter are not built; a date filter takes a relative value instead.

**The Limit Track Rule.** A number held against its limit is always drawn as a limit track: in the list, the inspector, the editor's "الرقم الآن" panel, and the email.
- **Track:** 8px in the list, 10px in the inspector and the editor, `grid` colour, square at inline-start and rounded 3px at inline-end.
- **Fill:** the accent from inline-start to the value, or to the limit when the value is past it and the condition is "above". For "below" the fill reaches the value.
- **Limit tick:** a 2px `prev` tick 5px taller than the track each side, with a 2px halo in the colour of the surface under it (panel, or `bg` inside the inspector's number panel).
- **The stretch between value and limit** is `warn` amber while the condition holds, from the limit to the value for "فوق" and from the value to the limit for "تحت". Nothing else on the track is amber, and the amber always comes with a word: "فوق الحد بـ 7". The distance is a word and a gap, never a sign, because a sign moves to the wrong side of a figure in right-to-left text.
- **Scale:** the larger of the value and the limit, plus 20%, so the tick never sits on the track's end. The value reads in figures, 40px 700 in the inspector and the editor, 18px in the list; the limit sits at the other end in muted 14px ("فوق 50").
- **No numeric track:** "تظهر صفوف" has no limit, so no track: the count of rows stands alone ("5 صفوف") with "الحد: أي صف". A check that failed has no number, so no track is drawn.
- **Screen readers:** the track is `role="img"` with one sentence: "57، والحد فوق 50، الشرط متحقق".

**The Alert State Rule.** An alert's state is a mark and a word, never colour alone, and the mark is a shape: a green circle for "طبيعي", an amber triangle for "تحقق شرطه", a coral diamond for "تعذّر الفحص", a hollow ring for "موقوف" and "لم يُفحص بعد", and a pulsing amber triangle for "جارٍ الفحص" during a manual check. Amber and not coral for a met condition, because a number crossing its limit may be good news; coral says the alert itself is broken. The marks are the Syntax State Rule's glyph pairing, drawn at 12px beside a word and at 11px on a bell.

**The Failed-Check-Is-Loud Rule.** An alert whose check failed says, in its inspector and its problem block, that no message will come about this number until the cause is fixed, even if the number crosses its limit. The list shows a dash and "آخر رقم معروف 2,100، اليوم 8:34 م" in place of a track, because a track drawn from an old value would look live. Failed alerts sort first. The problem block is a 10px-cornered panel with a full 1px border and a 12% wash of coral (failed) or amber (a message that did not fully arrive); it names the cause in the language's own sentence, "ماذا تفعل:" and the fix, and the actions that do it. It shows no machine code.

**The Alert Sentence Rule.** An alert is always stated as one sentence built from its settings: "يصل بريد إلى 6 أشخاص حين يزيد «الطلبات الملغاة» على 50. يُفحص كل ساعة، ولا يتكرر حتى يعود الرقم إلى 50 أو أقل." The settings are ink at 600 and the joining words are muted. It heads the inspector and composes live under the editor's title (`aria-live="polite"`). A paused alert starts "موقوف. كان يصل ...". A date inside it is kept whole and read left to right, and a quoted name keeps its quotes in the sentence's direction (`bdi`), so a Latin column name does not turn them over.

**The Same-Filters Rule.** An alert counts with the filter values saved on it, never with what the person who opens the dashboard has chosen. A date filter takes `@day:N` (today minus N days) or `@month:N` (the first of the month N months back) or a plain date, and the editor says each in words ("قبل 7 أيام"). A fixed date offers "اجعله نسبياً", which turns it into the day count that keeps its distance from today. A window ends yesterday, not today (the Complete-Days Rule): "اليوم" is the one partial day, for counts that only grow, and "تحت" with "اليوم" shows an amber note.

**The bell.** Admins see a 32px bell as the last card action, after edit, refresh and download, with the same hover and focus fade. A card with alerts shows its bell always, with an 11px state mark at its corner and a panel-coloured outline; on a card whose tools fade in, the bell stands apart at the end and the faded tools make room for it. The button's `aria-label` says the loudest state in words. A card with no alert: the bell is a link that opens the editor with the card fixed and the dashboard's filters copied into the link. A card with alerts: a 340px popover menu, "تنبيهات «البطاقة»", one row per alert (name, "فوق 50، كل ساعة", state), then after a seam "تنبيه جديد على هذه البطاقة" with its second line. On phones the same rows open in place under the card's three tools in the "⋯" menu, and the mark sits on "⋯". Viewers get none of it, and the dashboard asks for nothing: the counts come with the card.

**The list** (`/admin/alerts`). "التنبيهات" in the admin tree after "اللوحات". A segmented control "الكل | تحقق شرطه | تعذّر فحصه | موقوفة" with counts, two by two on a phone under 430px, then a framed table of four columns with two-line cells: the name at 600 with "المجلد › اللوحة" under it; the number and the limit on one line with the track under it; the state mark and word with "منذ اليوم 7:00 م"; the cadence with "آخر فحص قبل 20 دقيقة". Rows are ordered by state (failed, met, normal, new, paused), then by how near the number is to crossing its limit. The table's cell width is a fixed grid shared with its skeleton, and below 700px of table width the fourth column folds away. A phone shows each row as a card that leads with the state. The inspector is the 360px end column, and a bottom sheet at 1240px and below, opened by the address `/admin/alerts/<id>`.
- **Inspector:** name, path, sentence, filter tags; the number panel on the `bg` colour; three equal buttons "افحص الآن", "تعديل", "إيقاف مؤقت" (a check confirms in place first); the problem block; when it is checked next, how often, how it repeats; the last five events (a change of state, a message sent, a failed check; kept 90 days); the recipients (a refused address marked, a person who stopped it struck through); "معاينة الرسالة"; and the danger zone.
- **States:** loading (five skeleton rows), error with "إعادة المحاولة", empty (what an alert is, and that the easiest path is the bell), a filter with no rows, and mail not configured. "البريد غير مُعدّ في هذه النسخة." names no setting; "تنبيه جديد" is disabled.

**The editor** (`/admin/alerts/new`, `/admin/alerts/<id>/edit`). A two-column workbench: a 400px (340px at 1240px and below) settings column on the panel, groups separated by seams and headed in 14px ink-2, and on the other side the number now and the email. Under the title the live sentence; at inline-end the note, "إلغاء" and "حفظ التنبيه". Save is off only while the name, the column, the limit or the recipients are missing, and the note says which.
- **Settings:** the card (dashboard and card fixed when the editor opened from a card or edits an alert; the name is written from the condition until the admin writes one); the condition (the column and how rows become a number for a card that is not a number, "فوق حد | تحت حد | تظهر صفوف", the limit as a figure field that groups thousands when it loses focus, and a hint that fixes the edge: the limit itself does not hold the condition); the filter values; the check (hourly or daily at an hour, the next three checks, once or a daily reminder); the recipients.
- **The number now:** the number panel on the panel colour with the value fetched at this moment, and a line that says when the first message would go, or how far the number is.
- **The email:** a sandboxed frame (below) at 375px or 600px, the subject and preheader above it, and "أرسلها إليّ تجريبياً", which sends to the admin alone and says so in the note.
- **Preview timing:** the preview runs the card, so it is asked for only after the draft has held still for 800ms, and the last answer stays on screen until the next arrives.
- **Boards left out:** the dashboard list holds only boards that can take an alert. When it leaves some out, the line under it says which kinds and why. A board that did not load stays in the list, and the line under the card says so.
- **Narrow:** an editor under 42rem of its own width, on a phone or on a tablet beside the sidebar, shows tabs "الإعداد | المعاينة" under the header and a sticky bottom bar with the note, "إلغاء" and "حفظ التنبيه".
- **Touch:** under a finger, on a phone or a tablet, every field and button is 44px tall.

**The Sandboxed Email Rule.** An email preview is an `iframe` with an empty `sandbox` and the message in `srcdoc`: no script, form or navigation runs from it and it reads nothing of the page. It is the same HTML the server sends, written by the same code, on a light page whatever the theme.

**The recipients picker.** A combobox over the active users. Those who may not open the card's folder are listed dimmed with "لا يملك صلاحية «المبيعات»" and cannot be chosen; an email that belongs to no user says that messages reach Mijhar users only and where to add one. Chosen people are rows with the name, the email in LTR code and a remove button, and the admin is marked "(أنت)". The picker serves alerts and scheduled reports alike.

**The page behind the email's stop link** (`/alerts/<id>/leave`). Any signed-in recipient, no admin tree. It asks ("إيقاف وصول «اسم التنبيه» إليك؟") and stops on the one button. A person who is not a recipient, and an alert that does not exist, get one sentence and the way home.

**The card's delete confirmation** (dashboard editor) says how many alerts go with the card: "حذف البطاقة نهائياً؟ يحذف أيضاً تنبيهين عليها."

### Scheduled reports
A scheduled report emails one dashboard's cards on a fixed rhythm, with the filter values saved on it, to Mijhar users who may see every card in it. Only admins make and manage reports. The screens are the alert screens' world. The sentence, recipients picker, email frame, relative dates, mail-off note and stop page are shared with Alerts, not copied.

**The Schedule Sentence Rule.** A report is always stated as one sentence built from its settings: "يصل كل يوم أحد الساعة 8:00 صباحاً إلى 6 أشخاص، بأرقام آخر 7 أيام حتى أمس." The settings are ink at 600 and the joining words are muted. It heads the inspector and composes live under the editor's title (`aria-live="polite"`). A paused report starts "موقوف. كان يصل ...". With no recipients it drops "إلى ..." and ends "لم يُضف إليه أحد بعد." Those who stopped a report from the email are not counted.

**The Delivery Record Rule.** Every report shows how its last send ended as a 7px dot and a word, never colour alone: "أُرسل" green; "أُرسل ناقصاً" amber with the word in warn (a card failed, or the mail server refused an address); "لم يُرسل" and "فات موعده" coral with the word in down; "جارٍ الإرسال" amber and pulsing; "لم يكتمل" amber for a send still marked running after an hour; "لم يُرسل بعد" muted with no dot. Pause is not a result: it reads "موقوف" where the next send would be.

- **From a dashboard.** "التقارير المجدولة" appears in the title row's "…" menu (admins), with this dashboard's count in a 20px pill. The count is asked for when the menu opens, never with the board. With no report the row opens the editor on this dashboard with the filters in view. With reports it opens them in place: one row each (name, "أسبوعياً، الأحد، 8:00 ص، إلى 6 أشخاص", the delivery mark), then after a seam "جدولة جديدة بهذه الفلاتر" with the filters in words. On phones it is part of the menu's bottom sheet.
- **List** (`/settings/reports`, before "التنبيهات"). The muted line names the sender address and the server's offset; both are isolated left to right, so the sign of "+03:00" stays in front. "تقرير جديد" is the one primary. A segmented control "الكل | تحتاج انتباهاً | موقوفة" with counts, then a framed table of four two-line columns: the name at 600 over "المجلد › اللوحة"; the rhythm over "8:00 ص، إلى 6 أشخاص"; the delivery mark over the time; the next day over its hour. Rows are ordered by the next send, paused last; ArrowUp and ArrowDown walk them. A phone's row leads with delivery. The four states, the filtered-empty line and mail-off follow the alerts list.
- **Inspector** (360px column; a bottom sheet at 1240px and below): name, path, sentence, a tag for each filter that is not the period; "أرسل الآن", "تعديل" and "إيقاف مؤقت" at equal widths, where "أرسل الآن" confirms in place with the people and the dates and says the next send does not change; the problem block; the next send and "5 من 7" cards; the last five sends; the recipients; "معاينة البريد"; the delete zone. While a send runs the screen asks again every 3 seconds, and send and pause are disabled.
- **The problem block** is the alerts' block (full 1px border, coral or amber wash): the result, each cause in a sentence with no machine code, "ماذا تفعل:" and the fix, and the actions that do it (test the connection, send again, open the failed card, "كيف وصل", remove a refused address). It leaves once a later send fully arrives.
- **"كيف وصل"** opens the message alone under a 52px bar. No copy of a sent email is kept, so a line under the bar says it carries that send's dates and the cards' figures as they are now.
- **Editor** (`/settings/reports/new`, `/settings/reports/<id>/edit`): the alert editor's two columns, tabs and phone bar. Settings in order: the dashboard (fixed when opened from one) and the name, which follows the dashboard's title until the admin writes one; the rhythm (يومي، أسبوعي، شهري), its days as a four-column grid of 40px toggles (44px under a finger, like every field and button of the two editors), the day of the month, the hour and the next three sends; the recipients; the filter values; the cards as a checklist, each with how it appears in the email. The preview column stays in view and scrolls on its own. It is asked for 800ms after the last change that alters the message; recipients and pause do not. Save is off only while the dashboard, name, day, card or recipient is missing, or the two dates are reversed, and the note says which.
- **The period in a report.** A dashboard with a period pair shows one 44px select: "الأسبوع الماضي (آخر 7 أيام)", 30 and 90 days, this and last month, yesterday, today, all time, two fixed dates. "استبعد يوم الإرسال" is on for the 7, 30 and 90 day periods, because the report arrives before its day ends. The line under it names the dates the next report will cover. Other date filters take the relative values of Alerts, "آخر يوم في الشهر الماضي" included.
- **Stop page** (`/schedules/<id>/leave`): the alerts' stop page with the report's words.

### Roles
One role per person holds every permission (PROJECT_PLAN 2.32): folder grants ("يشاهد" or "يبني", covering everything under the folder) and, apart from them, the databases the role uses (browse or build visually, optionally with SQL). People, roles and folders are three views of one settings page, "الأشخاص والصلاحيات". The visual reference is `docs/design/roles-comp.html`; its personal grants and its separate pages are superseded.

**View access.** The action below each person's role opens a read-only dialog. Show the person's name, email and role. A disabled account carries a notice that the list only applies when active. Search matches names along a folder path or a database name. Mark ancestors that only provide a path as “Name only” and name the source of inherited access. Show allowed actions next to each active database, keeping the role’s build scope even when a search hides its folders. Disabled databases show their status. The role editor remains the only place to change grants.

**The Said-Once Rule.** A grant is chosen on one folder and shown there. Everything under it reads as inherited and quiet.

**The Build Mark Rule.** Building is one glyph, the pencil on a square, wherever it appears: the level control, the sidebar row where building starts, the folder head's "تبني هنا" tag, and the edit buttons. Viewing is the eye. A selected "يبني" takes the accent wash; an inherited view carries no icon.

**The Role Sentence Rule.** What a role can do is one sentence in three parts, views, builds and uses, naming one or two folders or databases and counting from three. It is a three-cell strip in the editor, and one line in lists and under a role select.

- **Folder tree.** One nested tree with a level control per row: "لا | يشاهد | يبني" where nothing above is granted, "يشاهد | يبني" under a view, a still "يبني" under a build. Projects are tinted rows with a monogram; each level indents by one guide line (22px, 12px on phones). A switch "ما يمنحه | كل المجلدات" filters to the granted branches without changing any control, and a search shows matches with the folders above them.
- **Databases.** One “لا وصول | المنشئ | مع SQL” control per database beside the folder tree. PostgreSQL and SQLite use “تصفّح” for the middle choice. A downgrade from SQL names the affected databases before saving.
- **Role editor.** The name is a 26px field in the header. The header, the sentence and the loss warning stick to the top on desktop; on phones a sticky bottom bar carries save, cancel and the loss. A save that takes something from holders says how many lose what. Leaving with a draft asks first.
- **Roles list.** Two-line rows (name, role sentence), holders by count and first name, the admin role locked ("كل شيء"). Delete confirms in a strip under the row; with holders the same strip refuses and lists them.
- **Builders.** Create and edit controls appear only where they build, folders under theirs included. The middle level on MySQL and MariaDB opens the visual builder. SQL text, free expressions, row sources and handwritten filter queries require the highest level. A saved query outside the grant keeps its query and row source when its title or display changes.
- **Locks** (public link, alert, scheduled report, SQL outside the role’s SQL grants) are always a lock glyph and one sentence in the place of the control, never a missing button and never a machine code.
- **States.** Every screen has skeleton, empty that teaches, error with retry (nothing partial is shown for permissions) and data.

### Query log
`/settings/query-log` (admins; `/admin/query-log` redirects there). The design is `docs/design/querylog.md` and `docs/design/querylog-comp.html`; this section is what was built. It is a triage queue, not a log dump: cards that need attention lead, each with its run history in one line.

- **Layout:** the page runs to the edges beside the sidebar and draws its own header (no settings breadcrumb): the headline, a muted line on what is kept, and at inline-end "حُدّث 10:24" with a refresh button. Under it the filter bar, closed by a seam. Then the list on the panel and the 360px inspector at inline-end, each scrolling on its own. At 1240px and below the inspector is a bottom sheet, 640px at most.
- **Filters:** the period (24 ساعة, 7 أيام, 30 يوماً, 90 يوماً; 7 أيام by default), then الحالة and المصدر (checkboxes, several at once, the menu stays open) and المستخدم and قاعدة البيانات (radios, one value, "الكل" first). Every option carries its run count under the other filters; the user menu searches by name or email. A card chip appears when the inspector narrows the log to one group. Everything is in the address, with the tab and the selection, so a link brings the view back. A menu is a 280px popover, and a bottom sheet on phones. On a phone a chosen user or database shows its name alone.
- **Tabs:** "حسب البطاقة" and "كل التشغيلات", each with its count, and "فشل 48 من 1,916 تشغيلاً" at inline-end. Each tab reads its own list only; the other count appears once it is known.
- **By card:** البطاقة (title, then folders › dashboard), الحالة (dot and word, a muted line), آخر التشغيلات (the strip), التشغيلات, المدة (ث) (the average, then the longest). The last two headers sort descending, ascending, then back. "تحتاج انتباهاً" first, worst first (فشل متواصل، المهلة، الأخطاء، البطء، القطع), then "تعمل كما يجب" ("لا تحتاج انتباهاً" under a status filter). The server decides the state: تفشل كل مرة، تنتهي مهلتها، أخطاء متكررة (coral), بطيئة، نتيجتها مقطوعة (amber). A row with no state claims no more than it knows: سليمة، فشل عابر، بلا تنبيه (editor drafts), بلا بطاقة. Runs with no card group by database: تصفح الجداول، تصدير الجداول، تجارب المحرر، and "بطاقات محذوفة وقوائم الفلاتر" (the log cannot tell those two apart). The server sends 500 groups at most; when exactly 500 arrive the list says only the first 500 are shown.
- **Run by run:** الوقت، الحالة (with a short cause where there is one), ما شُغّل (title, source tag, path), المستخدم، المدة (ث)، الصفوف. A run of a public link, a report or an alert has no user and is told by its source. Day headings stick under the column headers. Sorting by duration is longest first only; day headings give way to the day under each time, and "الأحدث / الأقدم" become "السابق / التالي". 50 runs a page.
- **Inspector, a card:** the title and path, the state with one sentence of figures, up to three error sentences with their counts, a note when the card was edited just before a failing streak, "فتح في المحرر" and "فتح اللوحة", the large strip, the figures, the last six runs, and "كل تشغيلاتها في السجل". A group with no card has "فتح المستعرض" or "فتح المحرر", and none for deleted cards.
- **Inspector, a run:** the way back to its card, the status with one sentence, the error sentence, what the editor can still tell about the query (the log keeps no text), the actions, the figures, and the strip around the run with the run ringed. Error codes never show.
- **States:** skeleton rows in the card table's shape with a skeleton inspector; first install (no filter bar, three steps, "إضافة قاعدة بيانات"); no match, with "مسح الفلاتر" and "آخر 90 يوماً"; load error with "إعادة المحاولة". The inspector closes for the last three. When nothing needs attention the group keeps its heading, with a green check and one sentence on what that means.
- **Narrow list:** below 640px of list width (a container query) rows take three lines and the column headers go: a card shows title and state, path and the state's line, counts and a 140px strip; a run shows title and status, source and path and time, then user, duration and rows.

**The Run Strip Rule.** A card's history is its last 40 runs in one line, oldest at the left and newest at the right, in an LTR wrapper like a chart's time axis. Each run is a tick: its height is the run's duration against the database's time limit (linear, with a floor, full at the limit), and its colour its status: prev for ok, coral for error, timeout and blocked, amber for cut. A failed tick is at least 40% tall, so a streak of quick failures reads as a block and still stays under the half-limit line, which is dashed. In a row it is 160 by 24px (3px ticks on 4px); in the inspector it is full width by 64px inside a seam frame, with the times of its ends, a legend, and an ink-2 rule where the card was edited. A hovered tick turns ink and names its time, status and duration (a tick carries no user or source); a click opens that run. The strip is never the only carrier of state: the row's dot and word say it, and the strip has a text alternative.

### Identity settings
`/settings/identity`, "الهوية والمظهر", admins only: the first settings item and where "الإعدادات" leads (`/settings` and the old `/settings/general` arrive here too). The reference is `docs/design/identity-comp.html`, drawn before the card shape joined it; where they differ, this section holds. A stepper beside a live preview, not a long form.

- **Header:** the headline الهوية والمظهر and a muted sentence, with no label above the headline. At inline-end the note, "إلغاء" and "حفظ".
- **Step column:** 400px on the panel at inline-start (360px at 1240px and below), five steps, any one opens directly. A step header is a 24px numbered circle, the title (15px, 600), the current value in muted 13px, then an amber dot with "لم يُحفظ" and a chevron. The circle is a strong-seam ring; a drawn check once the step holds a valid value of the client's; the accent while open; coral, with a coral value, while the value is refused. Each of the first four steps ends with "التالي: ...".
- **The steps:** (1) the name, 40 code points after trimming, with a counter. (2) the logo and its dark variant, then what the shape means for the bar and for the tab icon. (3) a 40px swatch that opens the native picker, a code HEX field (it takes `#ABC` and no `#`; an emptied field is Mijhar's colour), a verdict line naming the theme where the shade moved, and the table of fill, text and on-accent in both themes with their contrast and a "معدّل" tag. (4) two radio tiles, "تتبع لون العلامة" and "ثابتة", each with a drawn two-series example, and while following, the optional second colour with its own verdict and "إزالة". (5) "شكل البطاقات": two radio tiles, "متلاصقة" and "منفصلة", each with the board in miniature in that shape, its hint ("ورقة بيضاء واحدة، يفصل خلاياها خط رفيع. وهي الافتراضي." or "كل بطاقة وحدها على خلفية هادئة، وبينها فراغ."), and a line saying it reaches every dashboard and browse page. It is ticked when the shape is not the default.
- **Logo slot:** a 72px row, dashed when empty, accent border and wash while a file is dragged over it, coral border when the file is refused, with a coral line saying why; the slot keeps its previous logo. A 72 by 52px thumbnail on the `bg` of the theme it serves, the file name (or "الشعار المحفوظ") and size, and quiet "استبدال" and "حذف". Deleting the main logo deletes the dark one. SVG, PNG or WebP, 512 KB at most, a raster 112px tall at least.
- **Dark-logo warning:** with no dark variant, a main logo whose opaque pixels average below 3:1 on the dark `bg` gets an amber line, repeated over the dark preview.
- **Preview:** one frame per theme, side by side (stacked at 1240px and below), each re-declaring the tokens of its theme with the derived accent. Segmented controls choose لوحة or صفحة الدخول, and الوضعان, داكن or فاتح. The board view is the tab, the top bar, a small sample board built from the board's own parts (a lead number with its trend, two numbers, a two-series line, horizontal bars) labelled "بيانات تجريبية", a sample primary button and link, and the credit. The sample board is drawn in the chosen card shape before it is saved. While the colour is refused the frames take Mijhar's colour and say so.
- **Saving:** "حفظ" is the one primary, only with unsaved changes and nothing refused; otherwise it is off and the note says why. Nothing is uploaded before it. The card shape is the organisation's setting rather than part of the identity: it is sent only when it changed, after the identity, and a change of shape alone writes no identity. A failure is a coral-tinted strip under the header: nothing changed, or part was saved and the rest is still marked, with the server's sentence when it refused a value and "إعادة المحاولة"; no machine code. After saving, the console switches to the new identity: the screen's one authored motion, the new brand mark rising 4px out of a 3px blur over 360ms and accent fills cross-fading over 240ms.
- **Reset:** "استعادة هوية مِجهَر" at the foot of the column puts Mijhar's name, logo and colours in the draft and leaves the card shape; nothing changes until saved, so nothing asks to confirm.
- **States:** skeleton steps and frames while loading; a load error is one sentence and a retry.
- **Phone:** the steps fill the width over a fixed bottom bar: the note, then "معاينة", "إلغاء" and "حفظ" at 40px. "معاينة" opens the preview as a bottom sheet (82vh); with both themes the frames sit in a sideways scroll-snap row.
- The credit "بواسطة مجهر" is never editable.

### Not built in v1
The reference comp shows these, but v1 does not build them (owner, PROJECT_PLAN 2.9):
- Not planned: the sample-data tag, because Mijhar ships no demonstration data.
- Removed (owner, PROJECT_PLAN 2.12): the end-side inspector, the cards' "عرض الاستعلام" action, and the "رمز الخطأ" line. The reference comps are updated to match.

## Do's and Don'ts

### Do:
- **Do** separate regions by tone and space. Draw a 1px line only between rows and between joined cells.
- **Do** keep the accent to answers, selection, links and focus, and read it from the three accent tokens of the active theme.
- **Do** set every number in the figures' face with tabular Western digits, and keep JetBrains Mono for code, names from the database, emails and keys.
- **Do** write the value beside every `pale` mark.
- **Do** draw boards, maps and the builder in both card shapes.
- **Do** use logical properties for every placement, padding, margin, border, radius, and inset (`inline-start`, `inline-end`, `start`, `end`), including inside LTR wrappers.
- **Do** wrap SQL, code, keyboard hints, and time axes in an LTR container.
- **Do** render all four states for every card. The empty state must say why it is empty and offer the next action, and the error state must offer a retry.
- **Do** pair state colours with a glyph or a word.
- **Do** keep an Arabic `aria-label` on every icon-only control and a 2px accent focus outline on everything interactive.
- **Do** stop motion under `prefers-reduced-motion`.

### Don't:
- **Don't** use drop shadows or borders around cards. Depth is tonal.
- **Don't** add letter-spacing to Arabic text.
- **Don't** use `left`, `right`, `margin-left`, `text-left`, or other physical properties in layout.
- **Don't** derive the light theme by inverting the dark one. Each light value is tuned on its own.
- **Don't** let a client accent tint the syntax colours, the state colours, or the comparison series.
- **Don't** use the accent as a status colour, a navigation fill, or a button fill (sign-in excepted).
- **Don't** bring back The Working Console: graphite panels tiled with one-pixel seams, figures in mono, an accent primary button, joining lines in the tree, a graphite SQL block, a board with no number that leads.
- **Don't** hard-code colours, fonts, or spacing outside the single tokens file.
