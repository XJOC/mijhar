---
version: 1
slug: "frontend-src-features-dashboards-charts"
primary_target: "frontend/src/features/dashboards/charts"
related_targets: []
---

# Surface brief: chart types for dashboard cards

Scope: five card types added for Metabase parity (KPI over a time series, horizontal bars, bars with a line, funnel, gauge and progress bar) and their settings in the card editor, on the board and in the editor preview, desktop and phone. Mode: Operate.
Audience: managers who read finished boards on desktops and phones in equal measure; analysts who pick the type and its columns in the card editor.
Task: read a figure against what it is measured by (the period before, the goal, the first step, the band) at a glance, at any card size from 1 by 1 to 4 by 3.
Constraints: PRODUCT.md and DESIGN.md (seams, no shadows, one accent, Chart Palette, prev for every comparison, mono figures, riyal symbol, four card states, RTL with LTR time axes); no new package or font; drawn with Chart.js or HTML and CSS.
Unresolved: visual_config fields and the import mapping are proposals in docs/design/charts.md.

## Direction contract

THESIS: Every new type draws its figure against its reference, and the reference always wears the comparison grey: the previous point on the trend line, the goal tick on the progress track, the first step's full track behind each funnel step, the band edges around the gauge. It refuses decorative chart chrome: no hero numbers, no 3D funnels, no needle dials, no rainbow series.

OWN-WORLD: The Working Console unchanged: graphite panels on 1px seams, Console Cyan for the one measured series, Chart Palette slots for a second series, prev grey for every reference, green, coral and amber only with a glyph or word, JetBrains Mono for every figure, Alyamama labels, LTR plot areas for time, RTL rows for categories and steps.

STORY: A manager opens "أداء المتجر" and sees revenue up 12.4% on November with the two compared months marked on its line, the cities ranked from the right, orders against revenue on two labelled axes, where the purchase path loses people, satisfaction inside its good band, and the month's sales past their goal. An analyst opens a card, picks one of 11 types, sets the goal or which series is the line, and sees the card at its true board size.

FIRST VIEWPORT: Top bar and start-side tree; title row "أداء المتجر" with the sample tag; the seamed 4-column board at 174px rows: row 1 a 2-wide trend KPI with its line beside the figure, a 1-wide trend KPI and a 1-wide progress bar; rows 2 and 3 the 3-wide combo with the 1-wide gauge beside it. The preview bar at inline-end bottom switches view (board or editor), theme and state. Editor view: the 11-tile picker, per-type columns and the card at its true size.

FORM: grounded #4 (the editor stage: the card at its true size inside a ghost board row, sized from the editor), fused with grounded #2 (the live board holding every new type) as a view switch; #7 (phone-first stack) was compared and kept as the responsive rule, not the lead. seed:fe48a33ae2d5b92f

Signature interaction and motion: hovering the combo shows one crosshair and a tooltip with both series; hovering a trend line moves the compared pair, so any point reads against the one before it; nothing animates beyond 150ms colour changes, and reduced motion turns them off.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
