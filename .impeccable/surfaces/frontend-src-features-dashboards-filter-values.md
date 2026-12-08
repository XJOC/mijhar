---
version: 1
slug: "frontend-src-features-dashboards-filter-values"
primary_target: "frontend/src/features/dashboards/filter-values"
related_targets: []
---

# Surface brief: filter values from a query

Scope: a dashboard filter whose values come from a list: the value panel on the dashboard (search, single and multiple choice, long lists, value and label, its own states, freshness) and the values source in the dashboard editor (typed, fixed list, or a query the admin writes, with a preview). Desktop and phone. Mode: Operate. Lives inside the dashboard world (see the dashboards and find briefs, and DESIGN.md).
Audience: managers who change filters and share links (they never see SQL), and admins who set a filter's source; desktop and phone equally.
Task: a viewer opens "المدينة", types two letters, ticks two cities, applies, and every card follows; the link keeps the city ids. An admin picks "من استعلام", writes a one- or two-column query, previews the values as the viewer will see them, and saves.
Constraints: PRODUCT.md (RTL, read-only, filters in the URL, four states). Editor-only SQL. Project limits and the cache bound the list. No new font or package. The owner is absent: the layout is the designer's choice, recorded below.
Layout choice: three structures dealt from my ranked list (a centred search dialog like ⌘K, a two-pane panel, an inline combobox chip with tokens). Chosen: the two-pane panel, because it repeats the period popover's two-column grid under its chip, keeps what is chosen in view while search hides the rest, and folds into the same bottom sheet on the phone. The dialog was a modal for a task that needs no interruption; the combobox broke the "name then value" chip and grew the bar on phones.
Open: cascading filters (cities by region) are out of scope; static lists with labels; who may refresh a list.

## Direction contract

THESIS: The list is the source's own answer, with what you picked held beside it. One panel under the chip shows the values the admin's query returned, searchable, and a second pane keeps the choice in view while search narrows the list. It refuses the flat checkbox dropdown that hides picked values once you type, and the free text box that makes a manager guess a city's spelling.

OWN-WORLD: The dashboard's graphite console unchanged: a panel popover with a strong-seam border and 6px radius under a 36px chip, 1px seams between search, list, chosen pane and footer, no shadows. One cyan accent for the checked box fill, the active row's inset ring, focus, and the single primary "تطبيق". Amber word plus triangle for a value the list no longer has. JetBrains Mono for counts, ids and SQL.

STORY: A manager opens المدينة, sees 38 cities and the freshness line, types "الخ", ticks الخبر and الرياض, sees both in "المختارة", applies; the cards reload and the link carries city=6&city=1. Product is a single pick from a long list cut at 1,000, with a way to use a typed name. An admin opens the filter in the dashboard editor, switches the source to "من استعلام", writes SQL, previews 38 values as the viewer will see them, saves.

FIRST VIEWPORT: The dashboard screen: top bar, start tree, title row, filter bar (period, city with two picked, product, channel), the city panel open under its chip: search field on top, the 38-city list at inline-start with checkboxes and matched letters in bold, the 200px "المختارة" pane at inline-end, a footer with the count and freshness, a refresh icon, "إلغاء" and the primary "تطبيق". The board's KPI row and city bars sit under it.

FORM: the third dealt structure ("two panes: list and chosen"), position 3 on my ordered list of seven, seed:ac728766af290fce

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
