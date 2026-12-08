---
version: 1
slug: "frontend-src-features-dashboards-tabs"
primary_target: "frontend/src/features/dashboards/tabs"
related_targets: []
---

# Surface brief: dashboard tabs, text and heading cards

Scope: the dashboard's tab strip (view), text and heading cards on the board, tab management in the dashboard editor, and the text editor for text and heading cards; desktop and phone. Mode: Operate. Lives inside the dashboard world (see the dashboards brief and DESIGN.md).
Audience: managers who read and share a dashboard (desktop and phone equally), and admins who split a dashboard into tabs and write its notes.
Task: a viewer opens a tab, reads its cards and section headings, and shares a link that reopens the same tab and filters. An admin adds, names, orders and deletes tabs, moves cards between them, and writes text and heading cards without SQL.
Constraints: PRODUCT.md and DESIGN.md (seams, no shadows, one accent, RTL, mono figures, four states); filters belong to the whole dashboard; a tab's cards run only when it opens; no Markdown library, no new package or font.
Unresolved: data, API and import needs are proposals in docs/design/tabs.md; the allowed formatting set waits for parity-census.

## Direction contract

THESIS: Tabs are the board's own top edge: one underline strip, under the dashboard-wide filters and fused to the board by a seam, so the filters visibly scope every tab and the strip reads as part of the board, not as page navigation. Headings break the board into seamed sections on the ground. It refuses pill tabs above the title, per-tab filter bars, and headings drawn as one more boxed card.

OWN-WORLD: The Working Console unchanged: graphite ground, panels one step up, 1px seams, no shadows. The accent marks only the active tab's 2px underline, focus, links in text cards, and the one primary action. Tab names in Alyamama 14px; counts in JetBrains Mono. A heading card is 16px 600 ink set on the ground between two seamed board segments. A text card is a panel cell with no header tools, prose at 15px with a 68ch measure.

STORY: A manager opens "أداء المتجر", sees the overview tab, taps "العملاء"; its cards pulse once and fill, while text cards are there at once. They change the city, copy the link, and a colleague lands on the same tab and city. On a phone the strip sticks under the top bar and scrolls sideways. An admin adds a tab, renames it in place, moves two cards into it from their rows, deletes an old tab and sends its cards to another, then writes a note card and sees it at its board size before saving.

FIRST VIEWPORT: Top bar and start-side tree. Centre: breadcrumb, title row with "نسخ الرابط مع الفلاتر", "تعديل" and refresh; the filter bar with freshness at inline-end; then the tab strip (40px, underline tabs, an end-pinned "كل التبويبات" menu with a mono count when names overflow) on a seam; 14px below, the board: four KPI cells, the revenue line beside a text card, a heading "آخر الطلبات", and the table. Phone: the strip sticks at 52px under the top bar; the board is two columns.

FORM: grounded #1 of 7 (the board-edge underline strip), dealt; chosen over the dealt lead #7 (the tab as a filter-style select chip) and #4 (one long page of anchored sections), seed:2d48c8ddb409313a

Signature interaction and motion: opening a tab swaps the board instantly and runs only that tab's queries, so its cells pulse as skeletons while text and heading cards stand complete; the active underline slides to the new tab in 200ms with the standard ease; reduced motion snaps it.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
