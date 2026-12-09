# Navigation: rules, routes and needs

Status: the reference page is `docs/design/navigation-comp.html`. The owner approved the decisions this design rests on in `docs/reports/ux-review.md` ("المعتمد"). The layout itself was chosen by the designer, as the track asks, and the finish reviewer's `ship` verdict is the gate. The navigation rules below are already copied into `DESIGN.md` (Navigation and Layout). The routes, the API and the store needs are a proposal for the manager to move into `PROJECT_PLAN.md`.

## Decisions this design rests on

- Top bar: logo, search, "جديد" for admins, the account menu (language, theme, sign out). No project switcher.
- Four fixed sections: home, dashboards, data, settings (admins only, at the foot).
- Settings live in three places only: the settings page, the dashboard's edit mode, the account menu.
- Card shape (seamed or spaced) is one setting for the whole organisation, under settings › general. Not per dashboard.
- No start dashboard chosen by an admin.
- Data goes database, then table, then record, per the table-browse permission of each project. The database step is skipped when there is one.

## The layout: rail and context column

Three layouts were drawn in the same identity and measured against the owner's two daily tasks (open a dashboard and change its period; find a record in a table). The comparison is in `docs/reports/design-navigation.md`.

The chosen layout has one rule: **the rail picks the section, the column moves inside it, the main area does the work.** The dashboards tree, the data's databases and tables, and the settings menu are the same column, so no section invents its own navigation.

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
- Clicking the current section's item again hides or shows its column.

### Context column
- 240px (228px at 1240px and below), on the ground, seam at inline-end. A 44px head with the section's name and a 26px "إخفاء القائمة" icon button. The foot carries "بواسطة مجهر".
- Hidden by the person, it stays hidden (saved in the browser), and a "إظهار القائمة" icon button sits at the start of the breadcrumb.
- The home page has no column: the home page is itself the overview.
- **Dashboards column:** "المفضلة" first (when there is any), each with a filled accent-text star; then "المشاريع" with a "الكل" link to `/dashboards`, then the tree.
- **The tree:** project rows (chevron, 22px monogram tile, name at 500 in ink, dashboard count in mono small), folder rows (chevron, name, count), dashboard rows. Items are 32px (40px on phones), 4px radius. The current page takes the accent wash and `aria-current`.
  - Only the current project and folder open by default. The chevron opens and closes any of them, and that choice wins over the default.
  - One project: the project level is skipped. Folders sit at the top under the project's name as the group heading.
  - More than eight projects: a filter field ("تصفية المشاريع واللوحات") heads the column. It matches project and dashboard names and opens what matches.
- **The location trace:** guide lines in seam-strong join each child to its parent, a 1px vertical line at inline-start and a 10px tick into the item. The path from the project down to the current folder or dashboard is drawn in accent-text, so where you are reads at a glance among twenty projects. It is the only decoration in the column.
- **Data column:** "قواعد البيانات" (when there is more than one), each with its monogram; under the current one, its tables in mono with an approximate row count.
- **Settings column:** the settings menu (below).

### Home (`/`)
- Headline "الرئيسية" and one muted line. Two columns (one at 1060px and below):
  - **آخر ما فتحت** (wider): the last eight dashboards and tables opened, from every device, newest first. Each row: the type icon, the name (tables in mono), the place ("المشروع › المجلد", or the database for a table) in muted, the type word, and when.
  - **المفضلة:** starred dashboards with their place; the filled star un-stars in place.
- **كل المشاريع** under them: a seamed grid of project cells (4 columns, 3 at 1240px, 1 on phones), each a 32px monogram, the name, and "3 مجلدات · 9 لوحات". Up to eight; past that the heading link reads "عرض الكل (20)".
- **States:** loading is skeleton rows and cells; error is "تعذّر تحميل الرئيسية" with "إعادة المحاولة"; first visit says "لم تفتح شيئاً بعد" with what will appear and where to start, and "لا لوحات مفضلة" with how to add one. Outside an error, the projects grid always shows, so there is always a way forward; in an error, favourites and projects each say they wait for the home page to load.

### Dashboards browse
- `/dashboards`: the headline "اللوحات", a count line, and a seamed table of projects (monogram and name, folders, dashboards, database engine in mono). With one project it shows that project's folders directly.
- `/projects/:id`: the monogram and name as the headline, a count line, and the folders table (name, dashboards, last edit, "…").
- `/folders/:id`: the folder name, a count line, and the dashboards table (star toggle, name, cards, last edit, "…").
- Admin actions:
  - **مجلد جديد** (on the project page) and **لوحة جديدة** (on the folder page) open an inline row at the top of the table: icon, a 32px field, the primary "إنشاء" (or "إنشاء وفتحها", which opens the new empty dashboard), "إلغاء", and a hint line. An empty name says so in coral and keeps focus. Enter saves; Escape cancels.
  - **"…" per row** (a menu on the raised panel, a bottom sheet on phones): for a dashboard "إعادة تسمية", "نقل إلى مجلد…", then after a seam "حذف اللوحة" in coral; for a folder "إعادة تسمية" and "حذف المجلد".
  - **Rename** turns the row into the inline field, with "Enter للحفظ، Esc للإلغاء. الرابط لا يتغير."
  - **Move** opens a 460px modal dialog: a filter field, then folders grouped under each project's monogram, the current folder disabled ("المجلد الحالي"). Moving to another project says so in the foot. After the move, a toast says "نُقلت «…» إلى «…»" with "تراجع" for 8 seconds. A move is reversible, so it takes undo, not a confirmation.
  - **Delete** is irreversible, so it takes a confirmation row under the item, on the raised panel: "حذف «المرتجعات» و4 بطاقات نهائياً؟" with what else stops (public links and scheduled reports), a ghost coral "حذف اللوحة" and "إلغاء". A folder that still holds dashboards is not deleted: the row says to move them first.
- Viewers see the same pages without the "…" column and the create buttons.
- **Phones:** each row is a two-line block (name; then "7 بطاقات · عُدّلت أمس"), with the star at inline-start and a 40px "…" at inline-end.

### Dashboard title row
One order for every current and designed control:

1. After the title: the favourite star (26px icon button, `aria-pressed`, filled accent-text when on), then for admins the public-link tag when links exist ("رابطان عامان", opens the share panel), then the sample-data tag.
2. At inline-end: "نسخ الرابط مع الفلاتر", "تصدير" (with a chevron), "تعديل" (admins), refresh (icon), "…" (admins).
3. "…" holds what is used monthly or less: "التقارير المجدولة" (with its count), "الروابط العامة" (with its count), "ترتيب البطاقات" (until arrange joins edit mode), a seam, "نقل إلى مجلد…", "حذف اللوحة" (coral; it confirms on the folder page).

On phones, copy and export are icon-only (their labels stay for screen readers), "تعديل" is hidden as today, and the star stays beside the title.

### Data entry (`/data`)
- The headline "البيانات", one muted line, then one row per database the person may browse: monogram, name, the engine in mono, the table count. With one database the step is skipped and `/data` opens it.
- `/data/:id` lists its tables (mono name, approximate rows). The table and record screens are designed in a later track.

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
- The menu opens a drawer, with focus on the current section's tile, at inline-start (up to 320px or 88vw) over the scrim: the brand and a close button, the rail's items as a row of 56px tiles, then the current section's column (on the home page, the dashboards column). The drawer closes when a link is chosen. Closed, it is hidden from focus.
- Menus and the period list open as bottom sheets.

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
3. **Tree:** `GET /workspace/tree` already returns every project the person may see. Each folder needs `updated_at` and each dashboard its `card_count` and `updated_at` for the browse tables.
4. **Move:** `PUT /admin/dashboards/:id` accepts `folder_id` (today "a dashboard does not move to another folder"). Moving across projects is allowed; permissions follow the folder.
5. **Folder delete:** `DELETE /admin/folders/:id` answers `409 folder_not_empty` while it holds dashboards (a new error code, with its `errors.folder_not_empty` line in both language files).
6. **Organisation settings:** a table `settings (key, value)` or one row, with `board_layout` in `seamed | spaced`; `GET /api/v1/settings` (every signed-in user, for the board) and `PUT /api/v1/admin/settings`. The dashboard's own `layout` field is dropped from the editor; the import tool stops writing it.
7. **Attention dot:** the rail's dot reads the counts that the reports and alerts lists already return; no new route.

## Open questions

1. Should viewers be able to star a table, not only a dashboard? The design stars dashboards only.
2. A dashboard moved to another project: should the cards that query the old project's database warn? Cards may already come from several projects, so the design allows the move.
3. Should "آخر ما فتحت" be cleared from the account menu? The design does not offer it.
4. Should the home page show the projects grid to a person with one project? The design shows one cell, which links to the project.
