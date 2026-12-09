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

## Direction contract

THESIS: One rule moves you everywhere: the rail picks the section, the column beside it moves inside that section, and the main area does the work. The dashboards tree, the data's databases and the settings menu are the same column, so no section invents its own navigation. It refuses the admin-links-above-the-folders sidebar and the per-project lock.

OWN-WORLD: The graphite console unchanged: ground #101216, panel one step up, 1px seams, no shadows. The rail sits on the ground with 12px labels under 20px line icons; the current section takes the raised panel and an accent-text icon. The tree draws its guide lines in seam-strong, and the path to where you are is traced in accent-text, so the location reads at a glance among twenty projects. Mono for counts, dates and routes.

STORY: A manager lands on the home page, sees what they opened yesterday, opens it, picks "آخر 7 أيام", and moves to the sibling dashboard in the column with one click. An analyst picks البيانات, the one database is skipped, and the table list stays beside the rows. An admin adds a folder inline on a project page and moves a dashboard into it.

FIRST VIEWPORT: Desktop 1440: 48px top bar (brand, centred search with ⌘K, "جديد" for admins, avatar). 72px rail at inline-start: الرئيسية, اللوحات, البيانات, and الإعدادات pushed to its foot. 240px context column: المفضلة, then المشاريع as a collapsible tree with the trace. Main: the open dashboard's crumbs, title with the favourite star, actions in the decided order, the period chip first in the filter bar, the seamed board. Home has no column: recents and favourites lead, all projects below.

FORM: grounded structure 3 of 7 (rail and context column), the dealt lead, chosen by the designer over dealt structures 6 (sections in the top bar) and 5 (column browser), seed:37d0f8a48975357d. Signature move: the location trace along the tree's guide lines.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
