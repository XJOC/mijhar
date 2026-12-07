---
version: 1
slug: "frontend-src-features-dashboards"
primary_target: "frontend/src/features/dashboards"
related_targets: []
---

# Surface brief: dashboard screen

Scope: the dashboard view (project › folder › dashboard), desktop and phone. Mode: Operate.
Audience: analysts who build cards in SQL and managers who read and share, equal weight, desktop and phone equally.
Task: read a dashboard's figures at a glance, change filters, share the filtered link; analysts inspect or open a card's SQL.
Constraints: PRODUCT.md (white-label accent, RTL, tabular figures, four states per card, read-only).
Owner steer: all six first-round sketches rejected; dark-first developer console judged closest; Metabase is the craft bar (not the world).

## Direction contract

THESIS: A working console for numbers: panels tile the screen with one-pixel seams, and every card's SQL is one click away in a persistent inspector. It refuses the floating-card SaaS dashboard with shadows and a hero number.

OWN-WORLD: Graphite ground (#101216), panels one lightness step up, seams #262a31, no shadows. One cyan working accent (white-label) for selection, links, the primary series. Syntax-derived state colours: green up, coral down, amber pending. Alyamama for UI (owner's pick; UI sizes scaled 1.1x because it renders small; IBM Plex Sans Arabic as fallback), JetBrains Mono for figures and SQL. Light theme derived, never inverted.

STORY: A manager sees the four figures and the revenue trend in the first glance, changes the period, copies the link. An analyst clicks a card and its query, run time, and row count appear beside it, then opens it in the editor.

FIRST VIEWPORT: Top bar (brand, project, search ⌘K). Start-side tree of sections and folders. Centre: title row, filter bar, a seamed grid: four KPI cells, the daily revenue line (selected) with the city bars, the orders table starting below. End-side inspector showing the selected card's SQL, meta, open-in-editor, and an isolated delete.

FORM: challenger digital-design-canon-dark-first-developer-console (not on the grounded list; chosen by the owner over the assigned direction), seed:8cdce84d9a0e3bbd

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
