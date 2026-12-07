---
version: 1
slug: "frontend-src-features-dashboards-arrange"
primary_target: "frontend/src/features/dashboards/arrange"
related_targets: []
---

# Surface brief: dashboard arrange mode

Scope: the arrange mode of a dashboard (enter, move, resize, board shape, save or cancel), desktop and phone. Mode: Operate.
Audience: admins who own a dashboard; they arrange on office desktops and on phones in equal measure.
Task: put cards where they belong on the 4-column grid and give each its width (1 to 4) and height (1 to 3 rows of 174px), then save once.
Owner decisions: free placement by column and row (gaps allowed, not order-only); the phone arranges and resizes fully, with a map of the desktop board; width and height stay in the card editor too.
Constraints: PRODUCT.md and DESIGN.md (seams, no shadows, one accent, RTL, mono figures); WCAG 2.5.7, so every drag has a click path and a keyboard path; no new package or font.
Unresolved: the save endpoint and its conflict code are proposals in docs/design/arrange.md.

## Direction contract

THESIS: Arrange mode keeps the console's live board and puts an instrument beside it: a numbered map of the 4-column grid, where every card moves and resizes by drag, by two clicks, or by keys. It refuses the lifted, shadowed "jiggle" cards and the menu-only size editor.

OWN-WORLD: The Working Console unchanged: graphite ground, panels one step up, 1px seams, no shadows. The accent marks only the selected card, the drop footprint, focus, and "حفظ الترتيب". Coordinates and sizes in JetBrains Mono: ruler numbers, "3 × 2". The blueprint view draws cards as seam-bordered blocks (type glyph, title, mono size, a faint silhouette of the chart) over dashed empty slots. A dragged card does not float: an accent-bordered copy follows the pointer at 92% opacity, and its landing footprint is an accent wash with an inset ring.

STORY: An admin presses "ترتيب", drags the city bars to the start of row 2, sees the line chart slide aside into the space it left, widens a card from its corner, flips to "المخطط" to read every size at once, and saves. On a phone the admin taps a card in the list, taps a cell on the pinned map, sets width and height, and saves from the bottom bar. A keyboard user does the same with Space, the arrows, and Shift with the arrows.

FIRST VIEWPORT: Top bar. No tree, as in the editor. Centre: breadcrumb and title row with the change note, "إلغاء" and the primary "حفظ الترتيب" at inline-end; a toolbar with "البيانات | المخطط", "متلاصقة | منفصلة" and "تراجع"; the board at 174px rows with a grip in every card title and a resize corner at block-end inline-end. End column, 360px: "خريطة اللوحة" with column and row rulers, then the selected card's place, width 1 to 4, height, phone line, and the keyboard keys. Phone: the map pinned under the top bar, the card list in phone reading order, and a sticky bar with cancel and save.

FORM: grounded #6 (map beside the live board, the dealt lead) fused with grounded #2 (blueprint) as a view switch, by the owner's choice; phone is the map-and-list sketch chosen in the second round. seed:d775d3d5b3e66130

Signature interaction and motion: the board and the map move together; displaced cards glide to their new cells in 200ms (FLIP on transform), the footprint snaps instantly, and reduced motion snaps everything.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
