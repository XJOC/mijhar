# Navigation: rules, routes and needs

> `navigation-comp.html` draws the earlier shape (a rail of four sections). The sidebar that is built is described here and in `DESIGN.md` (Navigation and Layout); the track `nav-sidebar` replaced the rail on 2026-12-10, after the owner tried the first build.

Status: the sidebar has no reference page (this file and `DESIGN.md` are the design); `docs/design/navigation-comp.html` shows the earlier shape. The owner approved the decisions this design rests on in `docs/reports/ux-review.md` ("المعتمد"). The layout itself was chosen by the designer, as the track asks, and the finish reviewer's `ship` verdict is the gate. Revised by `design-nav-fix` after the owner's notes of 2026-12-09 (the column repeated the page's list, and the browse pages read as data tables); the comparison and both audits are in `docs/reports/design-nav-fix.md`. The navigation rules below are already copied into `DESIGN.md` (Navigation and Layout). The routes, the API and the store needs are a proposal for the manager to move into `PROJECT_PLAN.md`.

## Decisions this design rests on

- Top bar: logo, search, "جديد" for admins, the account menu (language, theme, sign out). No project switcher.
- One sidebar on every page but the card and text editors: home, favorites, projects with their folders, databases, and settings (admins only, at the foot). No rail of sections.
- Settings live in three places only: the settings page, the dashboard's edit mode, the account menu.
- Card shape (seamed or spaced) is one setting for the whole organisation, under settings › general. Not per dashboard.
- No start dashboard chosen by an admin.
- A project is only a root folder; folders nest; a database stands on its own and each card picks it (PROJECT_PLAN 2.31).
- Data goes database, then table, then record, per the table-browse grant of each database. The database step is skipped when there is one.

## The layout: one sidebar

The owner tried the rail-and-column build and asked for one permanent sidebar like Metabase's, visible from the first screen.

**The rule the layout keeps: no two regions on one screen show the same list.** The sidebar lists the places (projects, folders, databases). The page lists what is in the place (dashboards, tables).

- A folder lists its dashboards in the sidebar only while one of them is open, and a database lists its tables only while one of them is open. On those pages the main area is the dashboard or the table.
- `/folders/:id` and `/data/:id` list the dashboards and tables as tiles and cells; the sidebar shows the folder or database as the current place.
- The home page shows what was opened lately, and nothing the sidebar already lists.
- A project or folder row's name opens its page; its chevron opens and closes what is inside. A database row is a link.

## Rules (as written into DESIGN.md)

### Top bar
- 48px on the ground with a seam bottom rule (52px and sticky on phones).
- From inline-start: the brand (the client logo when one is set, see `identity.md`), the search trigger centred (a panel field up to 420px with the ⌘K hint; results in `find.md`), then "جديد" for admins (a secondary 32px button), then the avatar.
- There is no project switcher. Everything a person may open, in every project, is one tree.
- **"جديد"** offers "لوحة جديدة" (in the current folder, or "تختار مجلدها بعد الاسم"), "بطاقة في هذه اللوحة" (only on a dashboard), and "مجلد جديد" (in the current folder). Each opens its inline row on the page where the thing will live. Viewers do not see the button.
- **Account menu** (the avatar): the name, the email in Latin, the role; "المظهر" as a three-way segmented control (داكن | فاتح | تلقائي, which follows the device); focus enters on the checked option; "اللغة" as one row per language (unchanged rule); a seam; "تسجيل الخروج". It is the only place for personal settings.

### Sidebar
- 240px (228px at 1240px and below) at inline-start under the top bar, on the ground, with a seam at inline-end. It is on every page except the card editors and the text editor (`/dashboards/:id/cards/new`, `/cards/:id/edit`, `/editor/new`), which take the full width above 760px; the phone drawer still offers it there.
- A 44px head with the name "القائمة" and a 26px "إخفاء القائمة" icon button. Hidden by the person, it stays hidden (saved in the browser), and a "إظهار القائمة" icon button starts the breadcrumb of the page (the home headline, the "not found" page and the breadcrumbs of the other pages carry it).
- Order, top to bottom:
  1. "الرئيسية".
  2. "المفضلة": starred dashboards by name with a filled accent-text star. No group when there are none. The open dashboard is marked once, in the projects tree.
  3. "المشاريع": see Tree.
  4. "البيانات": each database the person may browse (a person with no database grant does not see the group), as a link with its monogram and name. When a table of it is open its tables hang under it.
  5. At the foot, past a seam, "الإعدادات" for admins, and under it a seam and "بواسطة مجهر". Inside the settings pages the settings pages open under "الإعدادات": عام، الأشخاص، الصلاحيات، قواعد البيانات، الروابط العامة، التنبيهات.
- **Rows:** 32px (40px on phones), 4px radius, ink-2 text that turns ink on hover over the raised panel; the current place takes the accent wash and `aria-current`. Counts sit at inline-end in mono small. Changing page scrolls the sidebar so the current item is in view, and an open database's tables wait for their schema before they are scrolled to.
- **Tree:** every row, project or folder, is a link to `/folders/:id` with the count of the dashboards under it; a row with something to open has a chevron button over its start (`aria-expanded`, named "فتح <الاسم>"). The folders on the way to the open dashboard or folder start open; a chevron choice wins over that. A project carries its monogram, a folder a folder icon; each level indents 20px on the location trace. A folder shows its dashboards only while one of them is open. With one project the project level is skipped: the project's name heads the group as a link, and what is in it follows. A folder on the way to a granted one shows its name and the way down only.
- **Filter:** more than eight projects put a filter field ("تصفية المشاريع واللوحات") under the group's label. It matches project, folder and dashboard names, opens what matches and lists the dashboards that match. More than twelve tables in the open database put "تصفية الجداول" over its tables.
- **Location trace:** a 1px guide in seam-strong joins each child to its parent with a 10px tick; the path down to the open item is drawn in accent-text.
- **States:** while the tree loads the sidebar shows "الرئيسية" and skeleton rows; when it fails, the message with "إعادة المحاولة"; with no projects, "لا توجد مشاريع متاحة لك بعد". The tables of an open database have their own skeleton and error with a retry.
- The credit shows once per screen: in the sidebar foot while it shows, otherwise in the page foot (and on phones always in the page foot).

### Home (`/`)
- The headline "الرئيسية" and "آخر ما فتحت": the last dashboards and tables opened, from every device, newest first, as tiles (four across, three at 1240px and below, one on phones). A dashboard tile is the shared tile with the place and "فتحتها قبل 20 دقيقة". A table tile has the same 5:2 frame holding the table mark, the name in mono, its database and the time. Starred dashboards are not left out: favorites are in the sidebar, not on the page.
- **States:** loading is skeleton tiles; an error is the message with "إعادة المحاولة"; with nothing opened, "لم تفتح شيئاً بعد", where to start (the projects in the sidebar) and the first three projects as links; with no project at all, the empty message and, for an admin, the way to add one. An admin's "مشروع جديد" (headline inline-end, and the "+" over the tree) opens its strip here.

### The board in miniature (shared tile)
- A dashboard tile is the dashboard's own board, drawn small: the seamed 4-column grid in a 5:2 frame, its first six row units (a KPI row is two units, a chart row four), each card a cell on the ground over strong seams. A cell carries one quiet mark of its kind in muted grey: a short bar for a KPI, a line for a line chart, three bars for a bar list, a ring for a pie, three rules for a table. No figures and no accent: it is drawn from the card positions only, so a map page runs no query.
- It follows the organisation's card shape: with "منفصلة" the cells part by 3px and carry their own border.
- Under it: the name at 500 in ink (one line, cut with an ellipsis), a muted line ("7 بطاقات · عُدّلت أمس"), then the 26px star toggle and, for admins, the "…" menu, both beside the name, 40px on phones.
- The whole tile opens the dashboard (the name is the link; the star and the menu sit above it). Hover takes the raised panel; keyboard focus rings the tile inside its edge.
- Phones: the tile is a row, the miniature 96px wide at inline-start, then the name, the star and the menu.

### Folder pages
- **`/folders/:id`** (a project and every folder under it): the crumbs (الرئيسية, then each folder down to this one), the name as the headline (with the monogram on a project), "3 مجلدات · 9 لوحات", then at inline-end "تصفية اللوحات" (past eight dashboards) and, for admins, "مجلد جديد", "لوحة جديدة" and the folder's "…". Then every folder directly inside as a group: a heading row (folder icon, the name as a link to the folder at 16px 600, the count in mono, and the admin's "…" right after it), chips for the folders inside it, and a seamed grid of its dashboard tiles. The page's own dashboards follow, under "لوحات هذا المجلد" when there are folders above them.
  - Folders are packed in order on five columns (four at 1240px and below, three at 1060px, one on phones): a folder takes as many columns as it has dashboards, so short folders share a row and the page has no half-empty strips. An empty folder takes two. A folder being renamed, confirmed for deletion or given a new dashboard takes the whole row.
- **Admin actions:**
  - **مجلد جديد** (or "مجلد جديد هنا" in a folder's "…") opens an inline strip above the folders; **لوحة جديدة** (or "لوحة جديدة هنا") opens one at the top of that folder: icon, a 32px field, the primary "إنشاء" (or "إنشاء وفتحها", which opens the new empty dashboard), "إلغاء", and a hint line. An empty name says so in coral and keeps focus. Enter saves; Escape cancels.
  - **"…"** (a menu on the raised panel, a bottom sheet on phones): on a tile "إعادة تسمية", "نقل إلى مجلد…", then after a seam "حذف اللوحة" in coral; on a folder heading "لوحة جديدة هنا", "مجلد جديد هنا", "إعادة تسمية", "نقل إلى مجلد…", "تحريك لأعلى" and "تحريك لأسفل", and "حذف المجلد".
  - **Rename** turns the tile's name into the field (the folder's heading, for a folder), with "Enter للحفظ، Esc للإلغاء. الرابط لا يتغير."
  - **Move** opens a 460px modal dialog: a filter field, then the folder tree (18px a level, the projects with their monograms), the current folder disabled ("المجلد الحالي"). A folder being moved is left out with what is in it, and is also offered "مشروع مستقل". Moving to another project says so in the foot. After the move, a toast says "نُقلت «…» إلى «…»" with "تراجع" for 8 seconds. A move is reversible, so it takes undo, not a confirmation.
  - **Delete** is irreversible, so it takes a confirmation strip under the folder's tiles, on the raised panel, while the tile takes a coral inset ring: "حذف «المرتجعات» و4 بطاقات نهائياً؟" with what else stops (public links and scheduled reports), a ghost coral "حذف اللوحة" and "إلغاء". A folder that still holds dashboards or folders is not deleted: the strip says to move them first.
- Viewers see the same pages without the "…" menus and the create buttons.

### Dashboard title row
One order for every current and designed control:

1. After the title: the favourite star (26px icon button, `aria-pressed`, filled accent-text when on), then for admins the public-link tag when links exist ("رابطان عامان", opens the share panel), then the sample-data tag.
2. At inline-end: "نسخ الرابط مع الفلاتر", "تصدير" (with a chevron), "تعديل" (admins), refresh (icon), "…" (admins).
3. "…" holds what is used monthly or less: "التقارير المجدولة" (with its count), "الروابط العامة" (with its count), "ترتيب البطاقات" (until arrange joins edit mode), a seam, "نقل إلى مجلد…", "حذف اللوحة" (coral; it confirms on the folder page).

On phones, copy and export are icon-only (their labels stay for screen readers), "تعديل" is hidden as today, and the star stays beside the title.

### Data (`/data`, `/data/:id`)
- `/data` has no page: it opens a database (the last one a table was opened from, read from `GET /me/recent`, else the first by name; the only one when there is one). A person with no table browsing lands on `/`. While the recent list loads, a skeleton; if it fails, the first by name.
- `/data/:id`: the crumbs ("البيانات"), the monogram and name as the headline, "14 جدولاً · MySQL 8.0", and a "تصفية الجداول" field at inline-end. Then the tables as a seamed grid of cells sorted by name (five across, four at 1240px, three at 1060px, one on phones): the name in mono, "128,400 صف تقريباً", and a 2px muted rule of its row count on a log scale against the largest table. The sidebar lists the database as the current place, without its tables.
- `/data/:id/:table` is a page with the rows; the sidebar lists the tables of its database under it, the open one on the accent wash.

### Settings (`/settings/*`)
The sidebar lists the settings pages under "الإعدادات" (the groups below are the order; the labels are not drawn in the sidebar). The first has no label, so its first item "عام" is not stuttered under a heading of the same word:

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
- The menu opens a drawer at inline-start (up to 320px or 88vw) over the scrim, with focus on the current item: the brand and a close button, then the sidebar as it is, without its head and foot (the page foot carries the credit). Choosing a link closes it; closed, it is hidden from focus.
- Menus and the period list open as bottom sheets.
- Tiles become rows, grids take one column, and the page's filter field takes the full width under the headline.

### Grids and states
- Tiles and cells sit in seamed grids as wide as their cells. A short last row is its own strip under the grid's start side, so no empty cell is drawn.
- While a page of tiles or cells loads or after it fails, the headline stands alone: no counts for data that has not arrived.

## Routes and redirects (proposal)

New routes in the web app:

| Route | Screen |
| --- | --- |
| `/` | Home |
| `/dashboards` | Redirects to `/` (every project is in the sidebar) |
| `/folders/:id` | A project or folder: its folders and dashboards |
| `/dashboards/:id` | Dashboard (unchanged, filters in the query string) |
| `/dashboards/:id/edit` | Dashboard editor (today `/admin/dashboards/:id`) |
| `/data` | Opens a database (see Data) |
| `/data/:databaseId`, `/data/:databaseId/:table` | A database's tables, a table's rows |
| `/settings` → `/settings/general`, `/settings/:page` | Settings |

Old routes redirect with `replace`, keeping their query string:

| Old | New |
| --- | --- |
| `/admin`, `/admin/users` | `/settings/general`, `/settings/people` |
| `/admin/projects`, `/admin/projects/:id` | `/settings/databases`, `/settings/databases/:id` |
| `/admin/permissions` | `/settings/permissions` |
| `/admin/dashboards` | `/` |
| `/admin/dashboards/:id` | `/dashboards/:id/edit` |
| `/admin/dashboards/:id/widgets/new`, `/admin/widgets/:id` | `/dashboards/:id/cards/new`, `/cards/:id/edit` |
| `/projects/:id/tables`, `/projects/:id/tables/:table` | `/data/:id`, `/data/:id/:table` |
| `/projects/:id` | `/` (a project is now a folder with its own id) |

A viewer who opens `/settings/*` lands on `/`. A person with no table browsing who opens `/data` lands on `/`. `/dashboards` replaces to `/`. Server API paths do not change.

## API and store needs (proposal)

1. **Favourites:** a table `favorites (user_id, dashboard_id, created_at, PRIMARY KEY (user_id, dashboard_id))`, deleted with the user or the dashboard. `GET /api/v1/me/favorites` (dashboard ids, newest first), `PUT /api/v1/me/favorites/:dashboard_id`, `DELETE /api/v1/me/favorites/:dashboard_id`. Bounded: 50 per user (`422 invalid_input` past it). Only dashboards the person may open are returned.
2. **Recents:** a table `recent_views (user_id, kind, target, viewed_at)` with `kind` in `dashboard | table`, kept to the last 8 per user on write. Written by the server when a dashboard is read (`GET /dashboards/:id`) and when a table's first rows page is read, so no extra request. `GET /api/v1/me/recent` returns them, dropping what the person can no longer open. This replaces the browser-only list proposed in `find.md`, because the owner uses the desktop and the phone equally; ⌘K reads the same list.
3. **Tree:** `GET /workspace/tree` returns the projects the person may see as nested folders, and apart from them the databases they may browse. Each dashboard needs its `card_count`, its `updated_at`, and an `outline` for the board in miniature: for each card that starts in the board's first three rows, `[x, y, w, h, kind]`, with `kind` one of `kpi | line | bar | pie | table | text | other`, at most 12 per dashboard (about 60 bytes a card, so twenty projects stay a few kilobytes). With tabs, the first tab. It is read from the stored layout, never from a query, so the map pages run no SQL. Folders need no date any more (the folder heading shows none).
4. **Database page:** for the database the person opens, the engine label ("MySQL 8.0"), the table count, and the three largest tables by approximate rows, for the panels on `/data`. They come from the same schema read that lists the tables with their approximate rows; one summary route (or a field per project in the tree) avoids a request per database.
5. **Move:** `PUT /admin/dashboards/:id` accepts `folder_id` (today "a dashboard does not move to another folder"). Moving across projects is allowed; permissions follow the folder.
6. **Folder delete:** `DELETE /admin/folders/:id` answers `409 folder_not_empty` while it holds dashboards (a new error code, with its `errors.folder_not_empty` line in both language files).
7. **Organisation settings:** a table `settings (key, value)` or one row, with `board_layout` in `seamed | spaced`; `GET /api/v1/settings` (every signed-in user, for the board) and `PUT /api/v1/admin/settings`. The dashboard's own `layout` field is dropped from the editor; the import tool stops writing it.
8. **Attention dot:** the dot on "الإعدادات" (not built yet) reads the counts that the reports and alerts lists already return; no new route.

## Open questions

1. Should viewers be able to star a table, not only a dashboard? The design stars dashboards only.
2. A dashboard moved to another project changes only who sees it: its cards keep their own databases.
3. Should "آخر ما فتحت" be cleared from the account menu? The design does not offer it.
4. Should the home page show the projects grid to a person with one project? The design shows one cell, which links to the project.
