---
version: 1
slug: "frontend-src-features-charts-rare"
primary_target: "frontend/src/features/charts/rare"
related_targets: []
---

# Surface brief: rare chart types for dashboard cards

Scope: four card types the Metabase import turns into tables today (Sankey, waterfall, map, pivot table), their cards on the board, their settings in the card editor and the editor preview, desktop and phone. Mode: Operate.
Audience: managers who read finished boards on desktops and phones in equal measure; analysts who pick the type and its columns in the card editor and write the SQL that feeds it.
Task: read a change, a flow, a place or a cross-tab at a glance at any card size from 1 by 1 to 4 by 3, and see in the editor, before saving, whether the query's result fits the type.
Constraints: PRODUCT.md and DESIGN.md (seams, no shadows, one accent, Chart Palette, prev for every reference, mono figures, riyal symbol, four card states, RTL with LTR time axes, Editor-Only SQL Rule); no new package, font or map file; drawn with Chart.js floating bars, SVG and HTML and CSS; drill.md for what a click does.
Unresolved: visual_config fields, the import mapping and the Sankey and map library proposals are in docs/design/rare-charts.md; the owner has not been asked about any of them.

## Direction contract

THESIS: The editor tells the analyst what the result fits before a type is picked, and every rare type degrades to something readable instead of breaking: the Sankey to a ranked flow list, the pivot to a scrolling grid with pinned headers and totals, the map to equal tiles, the waterfall to folded steps. It refuses a wall of unreadable marks and a chart that silently drops data.

OWN-WORLD: The Working Console unchanged: graphite panels on 1px seams, Console Cyan for the one measured series, green and coral only beside a signed figure and a triangle, one five-step value ramp derived from the accent for the map and the pivot's shading, prev grey for connectors, JetBrains Mono for every figure, Alyamama labels, LTR plots for the waterfall and the map, RTL flow for the Sankey and the pivot.

STORY: A manager opens "تحليلات المتجر" and reads how net profit moved from November to December, where visitors come from and where they end, which regions carry the orders, and revenue by region and month with its totals; a click on a region filters the board. An analyst opens a card, sees four new tiles marked as fitting the result, picks one, and gets one Arabic sentence when it does not fit.

FIRST VIEWPORT: Top bar and start-side tree; title row with the sample tag; three filters (period, channel, region); the seamed 4-column board at 174px rows: a 3-wide waterfall with the 1-wide tile map beside it, then a 2-wide pivot table and a 2-wide Sankey. The preview bar at inline-end bottom switches view (board or editor), theme, state and, in the editor, the query result. Editor view: the 15-tile picker with fit marks, per-type columns and the card at its true size.

FORM: grounded #5 of the ranked list (the editor proposes which of the new types fit the query's result and marks them before the pick), position 5 of 7, dealt with #3 (a table twin on every card) and #4 (a detail side panel). The twin was refused because it adds a control to every card header; the side panel was refused because the owner removed the end-side inspector and drill.md already settled marks, menu and rows page. seed:bb4c07e7ba19a28e

Signature interaction and motion: hovering a Sankey node lights its flows and dims the rest to a faint tint; hovering a waterfall bar, a tile or a pivot header dims the others to 55% and shows one tooltip with a last line that says what a click does; nothing animates beyond 150ms colour changes and a 120ms rise of the mark menu, and reduced motion turns them off.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
