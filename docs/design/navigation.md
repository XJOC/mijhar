# Navigation: rules, routes and needs

Status: the reference page is `docs/design/navigation-comp.html`. The owner approved the decisions this design rests on in `docs/reports/ux-review.md` ("المعتمد"). The layout itself was chosen by the designer, as the track asks, and the finish reviewer's `ship` verdict is the gate. Revised by `design-nav-fix` after the owner's notes of 2026-12-09 (the column repeated the page's list, and the browse pages read as data tables); the comparison and both audits are in `docs/reports/design-nav-fix.md`. The navigation rules below are already copied into `DESIGN.md` (Navigation and Layout). The routes, the API and the store needs are a proposal for the manager to move into `PROJECT_PLAN.md`.

## Decisions this design rests on

- Top bar: logo, search, "جديد" for admins, the account menu (language, theme, sign out). No project switcher.
- Four fixed sections: home, dashboards, data, settings (admins only, at the foot).
- Settings live in three places only: the settings page, the dashboard's edit mode, the account menu.
- Card shape (seamed or spaced) is one setting for the whole organisation, under settings › general. Not per dashboard.
- No start dashboard chosen by an admin.
- Data goes database, then table, then record, per the table-browse permission of each project. The database step is skipped when there is one.

## The layout: map and switcher

Three layouts were drawn in the same identity and measured against the owner's two daily tasks (open a dashboard and change its period; find a record in a table): first in `docs/reports/design-navigation.md`, then again for the owner's notes in `docs/reports/design-nav-fix.md`.

**The rule the layout proves: no two regions on one screen show the same list.** If the column lists projects, the main area shows something the column does not, or the page has no column.

It holds through two kinds of page:

- **Map pages** have no column. The main area is the map itself: home, `/dashboards`, `/projects/:id`, `/folders/:id`, `/data`, `/data/:id`.
- **Work pages** keep the column beside the work: a dashboard (and its edit route), a table (`/data/:id/:table`), a settings page. The main area shows the board, the rows or the settings, never a list the column has. The column moves sideways: a sibling dashboard or table is one click.

The rail picks the section and always leads to the section's first page. A project, folder or database row in the column only opens and closes, so no click inside the column lands on a map page, where the column is gone. The ways to a map page are named links: the rail item, the crumbs, and "عرض الكل" at the head of the tree.

## Rules (as written into DESIGN.md)

### Top bar
- 48px on the ground with a seam bottom rule (52px and sticky on phones).
- From inline-start: the brand (the client logo when one is set, see `identity.md`), the search trigger centred (a panel field up to 420px with the ⌘K hint; results in `find.md`), then "جديد" for admins (a secondary 32px button), then the avatar.
- There is no project switcher. Everything a person may open, in every project, is one tree.
- **"جديد"** offers "لوحة جديدة" (in the current folder, or "تختار مجلدها بعد الاسم"), "بطاقة في هذه اللوحة" (only on a dashboard), and "مجلد جديد" (in the current project). Each opens its inline row on the page where the thing will live. Viewers do not see the button.
- **Account menu** (the avatar): the name, the email in Latin, the role; "المظهر" as a three-way segmented control (داكن | فاتح | تلقائي, which follows the device); focus enters on the checked option; "اللغة" as one row per language (unchanged rule); a seam; "تسجيل الخروج". It is the only place for personal settings.

### Rail
- 72px at inline-start, on the ground, with a seam at inline-end.
- One 60px item per section: a 20px line icon over a 12px label. Hover takes the raised panel. The current section takes the raised panel, ink text, weight 500 and an accent-text icon, and `aria-current="page"`.
- Order: الرئيسية, اللوحات, البيانات, and الإعدادات pushed to the foot.
- البيانات shows only when the person may browse the tables of at least one project. الإعدادات shows only to admins. A viewer without table browsing sees two items.
- الإعدادات carries a 7px coral dot when a scheduled report's last send failed or an alert's check failed; its `aria-label` says it in words ("الإعدادات، تقرير واحد لم يُرسل").
- An item always opens its section's first page, the current one included. Hiding the column is the column's own button, not a second meaning of the rail item.

### Context column (work pages only)
- 240px (228px at 1240px and below), on the ground, seam at inline-end. A 44px head with the section's name and a 26px "إخفاء القائمة" icon button. The foot, past a seam so a scrolled tree ends cleanly, carries "بواسطة مجهر". The credit shows once per screen: in the column foot when a column shows, otherwise in the page foot (and on phones always in the page foot).
- Hidden by the person, it stays hidden (saved in the browser), and a "إظهار القائمة" icon button sits at the start of the breadcrumb of every work page.
- Map pages and the home page have no column.
- **Rows:** items are 32px (40px on phones), 4px radius. A container row (project, folder, database) is one button with the chevron at inline-start, `aria-expanded`, and its count; the whole row opens and closes it. A leaf row (dashboard, table) is a link; the current one takes the accent wash and `aria-current`.
- **Dashboards column** (a dashboard and its edit route): "المفضلة" first (when there is any), each with a filled accent-text star; the open dashboard is marked once, in the tree, not in this list. Then "المشاريع" with "عرض الكل" (the map), then the tree: projects, their folders, their dashboards.
  - Only the current project and folder open by default. A chevron choice wins over the default.
  - One project: the project level is skipped. Folders sit at the top under the project's name as the group heading, which carries "عرض الكل".
  - More than eight projects: a filter field ("تصفية المشاريع واللوحات") heads the column. It matches project and dashboard names and opens what matches.
- **Data column** (a table page): "قواعد البيانات" with "عرض الكل", then the databases as container rows (monogram, name, table count) over their tables in mono with an approximate row count, sorted by name. Only the current database opens by default. With one database, its tables sit under its name as a plain list. More than twelve tables: a filter field ("تصفية الجداول") heads the column. A cut table name keeps its start and loses its end.
- **The location trace:** guide lines in seam-strong join each child to its parent, a 1px vertical line at inline-start and a 10px tick into the item. The path down to the current dashboard or table is drawn in accent-text, so where you are reads at a glance among twenty projects. It is the only decoration in the column.
- **Settings column:** the settings menu (below).

### Home (`/`)
- The headline "الرئيسية", no line under it.
- **المفضلة** leads across the page: starred dashboards as tiles (the shared tile below), four across (three at 1240px and below, one per row on phones). Under the name, the place on one line and, when the dashboard was opened lately, "فتحتها قبل 20 دقيقة" on its own line, so the time is never cut. The filled star un-stars in place.
- Under it, two columns (one at 1060px and below):
  - **آخر ما فتحت:** the last dashboards and tables opened, from every device, newest first, **without the starred dashboards**: they sit right above, carrying their own time, so no dashboard shows twice on the home page. Each row: the type icon, the name (tables in mono), the place in muted, and when.
  - **كل المشاريع:** a seamed grid of project cells (two across, three at 1060px and below, one on phones), each a 32px monogram, the name, and "3 مجلدات · 9 لوحات". Up to eight; past that the heading link reads "عرض الكل (20)".
- **States:** loading is skeleton tiles, rows and cells; error is "تعذّر تحميل الرئيسية" with "إعادة المحاولة" in the favourites, and the two lists say they wait for it; first visit says "لا لوحات مفضلة" with how to add one, and "لم تفتح شيئاً بعد" with what will appear and where to start. When everything opened lately is starred, the list says so. Outside an error, the projects grid always shows, so there is always a way forward.

### The board in miniature (shared tile)
- A dashboard tile is the dashboard's own board, drawn small: the seamed 4-column grid in a 5:2 frame, its first six row units (a KPI row is two units, a chart row four), each card a cell on the ground over strong seams. A cell carries one quiet mark of its kind in muted grey: a short bar for a KPI, a line for a line chart, three bars for a bar list, a ring for a pie, three rules for a table. No figures and no accent: it is drawn from the card positions only, so a map page runs no query.
- It follows the organisation's card shape: with "منفصلة" the cells part by 3px and carry their own border.
- Under it: the name at 500 in ink (one line, cut with an ellipsis), a muted line ("7 بطاقات · عُدّلت أمس"), then the 26px star toggle and, for admins, the "…" menu, both beside the name, 40px on phones.
- The whole tile opens the dashboard (the name is the link; the star and the menu sit above it). Hover takes the raised panel; keyboard focus rings the tile inside its edge.
- Phones: the tile is a row, the miniature 96px wide at inline-start, then the name, the star and the menu.

### Dashboards map
- **`/dashboards`** (more than one project): the headline "اللوحات", a count line ("6 مشاريع · 27 لوحة"), and "تصفية المشاريع واللوحات" at inline-end. Then one panel per project in a seamed grid (three across, two at 1240px and below, one on phones): the 32px monogram, the name at 600 in ink, "3 مجلدات · 9 لوحات", up to three of its boards in miniature, and its folder names in one muted line. The whole panel opens the project.
  - The filter matches project names and dashboard names. A project kept for its dashboards shows those boards and "فيه:" with their names as links. Nothing left: "لا مشروع ولا لوحة باسم «…»" with "مسح التصفية".
  - With one project, `/dashboards` is that project's map, under the headline "اللوحات".
- **`/projects/:id`** (the project map): the crumbs, the monogram and name as the headline, "3 مجلدات · 9 لوحات", then at inline-end "تصفية اللوحات" (past eight dashboards) and "مجلد جديد" (admins). Then every folder as a group: a heading row (folder icon, the name as a link to the folder at 16px 600, the count in mono, and the admin's "…" right after it) over a seamed grid of its dashboard tiles.
  - Folders are packed in order on five columns (four at 1240px and below, three at 1060px, one on phones): a folder takes as many columns as it has dashboards, so short folders share a row and the page has no half-empty strips. An empty folder takes two. A folder being renamed, confirmed for deletion or given a new dashboard takes the whole row.
- **`/folders/:id`**: the crumbs, the folder name, "4 لوحات في المتجر الإلكتروني." and, for admins, "لوحة جديدة". Then its tiles on the full width.
- **Admin actions:**
  - **مجلد جديد** (on the project map) opens an inline strip above the folders; **لوحة جديدة** (on the folder page, or "لوحة جديدة هنا" in a folder's "…") opens one at the top of that folder: icon, a 32px field, the primary "إنشاء" (or "إنشاء وفتحها", which opens the new empty dashboard), "إلغاء", and a hint line. An empty name says so in coral and keeps focus. Enter saves; Escape cancels.
  - **"…"** (a menu on the raised panel, a bottom sheet on phones): on a tile "إعادة تسمية", "نقل إلى مجلد…", then after a seam "حذف اللوحة" in coral; on a folder heading "لوحة جديدة هنا", "إعادة تسمية" and "حذف المجلد".
  - **Rename** turns the tile's name into the field (the folder's heading, for a folder), with "Enter للحفظ، Esc للإلغاء. الرابط لا يتغير."
  - **Move** opens a 460px modal dialog: a filter field, then folders grouped under each project's monogram, the current folder disabled ("المجلد الحالي"). Moving to another project says so in the foot. After the move, a toast says "نُقلت «…» إلى «…»" with "تراجع" for 8 seconds. A move is reversible, so it takes undo, not a confirmation.
  - **Delete** is irreversible, so it takes a confirmation strip under the folder's tiles, on the raised panel, while the tile takes a coral inset ring: "حذف «المرتجعات» و4 بطاقات نهائياً؟" with what else stops (public links and scheduled reports), a ghost coral "حذف اللوحة" and "إلغاء". A folder that still holds dashboards is not deleted: the strip under its heading says to move them first.
- Viewers see the same pages without the "…" menus and the create buttons.

### Dashboard title row
One order for every current and designed control:

1. After the title: the favourite star (26px icon button, `aria-pressed`, filled accent-text when on), then for admins the public-link tag when links exist ("رابطان عامان", opens the share panel), then the sample-data tag.
2. At inline-end: "نسخ الرابط مع الفلاتر", "تصدير" (with a chevron), "تعديل" (admins), refresh (icon), "…" (admins).
3. "…" holds what is used monthly or less: "التقارير المجدولة" (with its count), "الروابط العامة" (with its count), "ترتيب البطاقات" (until arrange joins edit mode), a seam, "نقل إلى مجلد…", "حذف اللوحة" (coral; it confirms on the folder page).

On phones, copy and export are icon-only (their labels stay for screen readers), "تعديل" is hidden as today, and the star stays beside the title.

### Data (`/data`, `/data/:id`)
- `/data`: the headline "البيانات", one muted line ("6 قواعد تملك فيها صلاحية تصفح الجداول"), then one panel per database in a seamed grid (three across, two at 1240px and below, one on phones): monogram, name, the engine in mono and the table count, and "الأكبر" with its three largest tables as mono chips. The whole panel opens the database. With one database the step is skipped and `/data` opens it.
- `/data/:id`: the crumbs (when there is more than one database), the monogram and name as the headline, "14 جدولاً · MySQL 8.0", and a "تصفية الجداول" field at inline-end. Then the tables as a seamed grid of cells sorted by name (five across, four at 1240px, three at 1060px, one per row on phones): the name in mono, "128,400 صف تقريباً", and a 2px muted rule of the row count on a log scale against the largest table here, so 58 rows and 588,000 rows read apart at a glance. No icon: every cell is a table. A cell opens the table.
- `/data/:id/:table` is a work page: the data column beside the rows. The table and record screens are designed in a later track.

### Settings (`/settings/*`)
The column is the settings menu, in four groups. The first has no label, so its first item "عام" is not stuttered under a heading of the same word:

| Group | Item | Route | Replaces |
| --- | --- | --- | --- |
| (no label) | عام | `/settings/general` | new: the card shape for the organisation |
| | الهوية | `/settings/identity` | new (`identity.md`) |
| الأشخاص والصلاحيات | الأشخاص | `/settings/people` | `/admin/users` |
| | الصلاحيات | `/settings/permissions` | `/admin/permissions` |
| البيانات | قواعد البيانات | `/settings/databases`, `/settings/databases/:id` | `/admin/projects`, `/admin/projects/:id` (without its folders section) |
| المشاركة والمتابعة | الروابط العامة | `/settings/public-links` | new (`share.md`) |
| | التقارير المجدولة | `/settings/reports` | new (`schedule.md`) |
| | التنبيهات | `/settings/alerts` | new (`alerts.md`) |
| | سجل الاستعلامات | `/settings/query-log` | new (`querylog.md`) |

- An item appears when its feature is built. Counts sit at inline-end in mono small; a failed report takes a coral dot, an alert whose condition holds an amber triangle, each with words in `aria-label`.
- **عام:** "شكل البطاقات" as two radio cards ("متلاصقة", "منفصلة") with a small drawing of the board each, one line saying it applies to every dashboard, and "حفظ", primary only when there is a change, with a status line.
- Folders leave the project page: they are created, renamed and deleted on the dashboards pages.

### Phone (760px and below)
- The top bar: menu button, brand, then at inline-end search, "جديد" (admins) and the avatar as 40px icon buttons.
- The menu opens a drawer at inline-start (up to 320px or 88vw) over the scrim, with focus on the current section's tile: the brand and a close button, the rail's items as a row of 56px tiles, then, on a work page, the section's column. On a map page or the home page the drawer is the sections alone, as tall as its tiles: the page under it is already the map. The drawer closes when a link is chosen. Closed, it is hidden from focus.
- Menus and the period list open as bottom sheets.
- Tiles become rows, panels and grids take one column, and the page's filter field takes the full width under the headline.
- In the drawer, the column has no head (the selected section tile names it) and no foot (the page foot carries the credit).

### Map grids and states
- Panels, tiles and cells sit in seamed grids as wide as their cells. A short last row is its own strip under the grid's start side, so no empty cell is drawn.
- While a map page loads or after it fails, the headline stands alone: no counts for data that has not arrived.

## Routes and redirects (proposal)

New routes in the web app:

| Route | Screen |
| --- | --- |
| `/` | Home |
| `/dashboards` | All projects (or the one project's folders) |
| `/projects/:id` | A project's folders |
| `/folders/:id` | A folder's dashboards |
| `/dashboards/:id` | Dashboard (unchanged, filters in the query string) |
| `/dashboards/:id/edit` | Dashboard editor (today `/admin/dashboards/:id`) |
| `/data`, `/data/:projectId`, `/data/:projectId/:table` | Data |
| `/settings` → `/settings/general`, `/settings/:page` | Settings |

Old routes redirect with `replace`, keeping their query string:

| Old | New |
| --- | --- |
| `/admin`, `/admin/users` | `/settings/general`, `/settings/people` |
| `/admin/projects`, `/admin/projects/:id` | `/settings/databases`, `/settings/databases/:id` |
| `/admin/permissions` | `/settings/permissions` |
| `/admin/dashboards` | `/dashboards` |
| `/admin/dashboards/:id` | `/dashboards/:id/edit` |
| `/admin/dashboards/:id/widgets/new`, `/admin/widgets/:id` | `/dashboards/:id/cards/new`, `/cards/:id/edit` |
| `/projects/:id/tables`, `/projects/:id/tables/:table` | `/data/:id`, `/data/:id/:table` |

A viewer who opens `/settings/*` lands on `/`. A person with no table browsing who opens `/data` lands on `/`. Server API paths do not change.

## API and store needs (proposal)

1. **Favourites:** a table `favorites (user_id, dashboard_id, created_at, PRIMARY KEY (user_id, dashboard_id))`, deleted with the user or the dashboard. `GET /api/v1/me/favorites` (dashboard ids, newest first), `PUT /api/v1/me/favorites/:dashboard_id`, `DELETE /api/v1/me/favorites/:dashboard_id`. Bounded: 50 per user (`422 invalid_input` past it). Only dashboards the person may open are returned.
2. **Recents:** a table `recent_views (user_id, kind, target, viewed_at)` with `kind` in `dashboard | table`, kept to the last 8 per user on write. Written by the server when a dashboard is read (`GET /dashboards/:id`) and when a table's first rows page is read, so no extra request. `GET /api/v1/me/recent` returns them, dropping what the person can no longer open. This replaces the browser-only list proposed in `find.md`, because the owner uses the desktop and the phone equally; ⌘K reads the same list.
3. **Tree:** `GET /workspace/tree` already returns every project the person may see. Each dashboard needs its `card_count`, its `updated_at`, and an `outline` for the board in miniature: for each card that starts in the board's first three rows, `[x, y, w, h, kind]`, with `kind` one of `kpi | line | bar | pie | table | text | other`, at most 12 per dashboard (about 60 bytes a card, so twenty projects stay a few kilobytes). With tabs, the first tab. It is read from the stored layout, never from a query, so the map pages run no SQL. Folders need no date any more (the folder heading shows none).
4. **Data map:** for each database the person may browse, the engine label ("MySQL 8.0"), the table count, and the three largest tables by approximate rows, for the panels on `/data`. They come from the same schema read that lists the tables with their approximate rows; one summary route (or a field per project in the tree) avoids a request per database.
5. **Move:** `PUT /admin/dashboards/:id` accepts `folder_id` (today "a dashboard does not move to another folder"). Moving across projects is allowed; permissions follow the folder.
6. **Folder delete:** `DELETE /admin/folders/:id` answers `409 folder_not_empty` while it holds dashboards (a new error code, with its `errors.folder_not_empty` line in both language files).
7. **Organisation settings:** a table `settings (key, value)` or one row, with `board_layout` in `seamed | spaced`; `GET /api/v1/settings` (every signed-in user, for the board) and `PUT /api/v1/admin/settings`. The dashboard's own `layout` field is dropped from the editor; the import tool stops writing it.
8. **Attention dot:** the rail's dot reads the counts that the reports and alerts lists already return; no new route.

## Open questions

1. Should viewers be able to star a table, not only a dashboard? The design stars dashboards only.
2. A dashboard moved to another project: should the cards that query the old project's database warn? Cards may already come from several projects, so the design allows the move.
3. Should "آخر ما فتحت" be cleared from the account menu? The design does not offer it.
4. Should the home page show the projects grid to a person with one project? The design shows one cell, which links to the project.
