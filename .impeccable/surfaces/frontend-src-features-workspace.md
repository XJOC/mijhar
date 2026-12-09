---
version: 1
slug: "frontend-src-features-workspace"
primary_target: "frontend/src/features/workspace"
related_targets: []
---

# Surface brief: navigation

Scope: the whole app shell, desktop and phone: top bar, the section rail and its context column, the home page, the dashboards browse pages (all projects, a project, a folder) with the admin's folder and dashboard actions, the first step of the data section (choose a database), the settings page's structure and inner menu, the account menu, the dashboard title row's order, the routes and the redirects from the old ones. Mode: Operate.
Audience: managers who open and share dashboards and analysts who build them, equal weight, desktop and phone equally. Admin work is monthly or rarer.
Tasks that rank the layout: (1) open a dashboard and change its period; (2) find a record in a table. The owner reaches dashboards from the home page and from browsing collections.
Binding (owner, docs/reports/ux-review.md "المعتمد"): top bar of logo, search, "جديد" (admin), account menu, no project switcher; four fixed sections (home, dashboards, data, settings at the foot, admin only); settings in three places only (settings page, dashboard edit mode, account menu); card shape is one organisation setting under settings › general; no admin-chosen start dashboard.
Constraints: PRODUCT.md and DESIGN.md unchanged in world (graphite, seams, one accent, Alyamama and JetBrains Mono, logical properties). No new font or package. Sample data labelled, no real project names.
Decision: designer's pick among three dealt layouts (no owner question by the track's rule): the rail and context column. Rejected: sections in the top bar (contradicts the approved side menu, and sibling dashboards cost two clicks), and a column browser on the dashboards page (the browser disappears once a dashboard is open, so moving to a sibling dashboard means going back).
Revision (design-nav-fix, owner's notes 2026-12-09): the column and the main area showed the same list on every browse page, and browse pages read as data tables. Binding rule since then: no two regions on one screen show the same list. Designer's pick among three dealt fixes (map and switcher; rejected: a column browser with a preview pane, and no column with breadcrumb menus); see docs/reports/design-nav-fix.md.

## Direction contract

THESIS: Browse pages are the map; work pages carry the map as a column. A project page lays out its folders and their dashboards full width, with no column beside it; a dashboard, a table or a settings page keeps the column, so moving to a sibling is one click while the main area does the work. It refuses the sidebar tree beside a table of the same tree.

OWN-WORLD: The graphite console unchanged: ground #101216, panel one step up, 1px seams, no shadows, one accent, Alyamama and JetBrains Mono. Every dashboard tile carries its own board in miniature: the seamed 4-column grid drawn from its card positions, cells on the raised panel over strong seams, marks in muted grey, no data and no accent. In the column the tree draws guide lines in seam-strong and traces the path to where you are in accent-text.

STORY: A manager lands on home, recognises a favourite by its shape, opens it, picks "آخر 7 أيام", and moves to the sibling dashboard in the column with one click. Browsing, they pick اللوحات, choose a project panel, and open a tile. An analyst picks البيانات, filters the tables, opens orders, and the table list stays beside the rows. An admin adds a dashboard inline from a folder's menu on the project map.

FIRST VIEWPORT: Desktop 1440, a project map: 48px top bar (brand, centred search with ⌘K, "جديد" for admins, avatar); 72px rail; no column; the main area 1320px wide: crumbs, the 32px monogram and project name as the headline, a count line, a filter field and "مجلد جديد" (admins) at inline-end; then each folder as a group: a heading row (name, mono count, "…") over a seamed grid of dashboard tiles, five across, each the miniature board, the name at 500, "7 بطاقات · أمس" muted, and a star. A dashboard page: the same top bar and rail, the 240px column (المفضلة, then the projects tree with the trace), the board in the main area.

FORM: grounded structure 1 of 7 (map and switcher), dealt third behind structures 5 (column browser) and 4 (no column), chosen by the designer, seed:142ceac19ff50799. Signature move: the location trace along the tree's guide lines, kept; the board in miniature is content, drawn from the product's own layout.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
