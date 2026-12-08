---
version: 1
slug: "frontend-src-features-dashboards-drill"
primary_target: "frontend/src/features/dashboards/drill"
related_targets: []
---

# Surface brief: click on a chart (drill)

Scope: a click or tap on a mark of a dashboard card (column, bar row, line point, pie slice, funnel step, table cell), the small menu it opens, the filter it writes to the dashboard, and the rows page that shows the rows behind a mark; desktop and phone. Mode: Operate. Lives inside the dashboard world (see the dashboards brief and DESIGN.md).
Audience: managers who read a dashboard and want to see what is behind a number (desktop and phone equally), and analysts who check the rows.
Task: click a column and the whole dashboard answers for that value, with a line that says what changed and a way back; or open the rows behind a mark, read them, export them, and return to the board where they left it.
Constraints: PRODUCT.md and DESIGN.md (seams, no shadows, one accent, RTL, mono figures, four states); the Editor-Only SQL Rule (no SQL, no filter syntax, no error codes anywhere here); a filter value goes to the dashboard filter of the same name and is written to the link; rows come from the card's own query with one more condition, within the project's limits; no new package or font.
Unresolved: data, API and import needs are proposals in docs/design/drill.md; the owner decides whether SQL cards may carry a second "rows" query.

## Direction contract

THESIS: The chart is the control. A click on a mark either filters the board in place, with the chosen mark kept lit and one line under the filters that says what changed and offers undo, or opens the rows behind it on a page of its own that a link reproduces. Nothing sits over the board: no modal, no dock, no card that flips. It refuses a right-click menu, per-card click settings the viewer must understand, and rows squeezed into a side panel.

OWN-WORLD: The Working Console unchanged: graphite ground, panels one step up, 1px seams, no shadows. The accent marks only selection: the lit mark, the scope chip of the clicked value, focus. The mark menu is the "جديد" menu's language (raised panel, strong-seam border, 6px radius, a muted second line per item). The rows page is the explorer's table: sticky muted header, mono figures end-aligned, muted IDs and times, grid-colour row rules. Chosen marks at full strength, the rest at 55%, as the combo hover already does.

STORY: A manager reads orders by city, clicks the Riyadh column: the cards that use the city run again, the chip reads "المدينة الرياض", and a line under the filters says what happened with "تراجع". Browser Back also undoes it. She clicks the spike on 2 December in the revenue line: no filter fits a day, so the rows behind that day open on their own page under the same filters, with CSV and a link she can send. Back returns to the board where she was. On a phone the first tap opens the same menu, which doubles as the tooltip, and nothing runs until she picks an action.

FIRST VIEWPORT: Top bar and start-side tree. Centre: breadcrumb, title row with the copy-link button, the filter bar (period, city, channel) with freshness at inline-end, then the board: four KPI cells (not clickable), the revenue line beside the channel pie, then orders by city as columns. One column shows the mark menu with two actions. Phone: two-column board, the same menu with 56px rows.

FORM: grounded #3 of 7 (rows on a page of their own, a menu at the mark), dealt as the lead; chosen over #7 (rows in a modal) and #6 (the card flips into its rows), seed:2dfee262a3c82827

Signature interaction and motion: the lit mark. After a filter click, the chart keeps the clicked value at full strength and dims the others to 55%, the chip takes a 1.2s accent wash that fades, and the cards that use the filter pulse as skeletons; the menu rises 4px in 120ms; reduced motion shows the end states at once.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
