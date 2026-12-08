# Find, create, period: proposed rules

Status: **proposal**, from the `design-find` track. The approved reference page is `docs/design/find-comp.html`. Nothing here is in `DESIGN.md` or `PROJECT_PLAN.md` yet: the design conversation moves the rules into `DESIGN.md`, and the manager moves the API needs into the plan.

The three tools live inside the dashboard world unchanged: graphite panels, 1px seams, no shadows, one working accent, Alyamama with JetBrains Mono for figures. The owner chose the "location first" layout and added type tabs from a second layout.

## Proposed DESIGN.md sections

### Search (⌘K)
Search finds a dashboard, a card, a table, or a folder by name, and shows each result where it lives.
- **Trigger:** the top-bar field reads "ابحث عن لوحة أو بطاقة أو جدول". It drops "أو جدول" when the person may browse no project's tables. The hint is ⌘K on Apple devices and Ctrl K elsewhere, in an LTR kbd, and the shortcut also closes the search. On phones the trigger is a 36px icon.
- **Dialog:**
  - A native modal dialog, 640px wide and 64px from the top, on the panel with a strong-seam border, a 6px radius, and the 50% scrim.
  - Height is at most `min(600px, 100vh − 96px)`, and only the result list scrolls.
  - It opens with a 6px rise over 180ms.
  - On phones it fills the screen: a 56px input row ends with "إلغاء", and the keyboard footer is hidden.
- **Input:** 52px tall with 16px text, and "Esc" at its end.
- **Before typing:**
  - "آخر ما فتحته" lists up to 8 places the person opened from search. They are kept in the browser per user and filtered by current permissions.
  - With no history, two lines explain what search covers.
  - No tabs show before typing.
- **Type tabs:** they appear with the first letter.
  - The tabs are الكل، لوحات، بطاقات، جداول، مجلدات, each with a mono count, and the selected tab has the 2px accent underline.
  - A tab with no matches dims to 55% and Tab skips it. "جداول" is absent when the person may browse no tables.
  - Tab and Shift+Tab move between tabs while focus stays in the input.
- **Groups:**
  - Results are grouped by project, the current project first and the others by name, under a 13px muted project heading.
  - Inside a project come dashboard blocks, then folders, then tables.
- **Location first:**
  - A dashboard row shows its folder in muted text. Its matching cards sit under it on a strong-seam elbow connector (├ for middle rows, └ for the last), each with its chart-type icon and type word (مؤشر، خطي، أعمدة، مساحة، دائري، جدول).
  - A card that matches inside a dashboard that does not still brings its dashboard, drawn in muted text as context.
  - A block shows at most 4 cards, then a row "وN بطاقات أخرى في هذه اللوحة" that expands in place.
  - In the "بطاقات" tab, every dashboard row is context. In the "لوحات" tab, dashboards stand alone.
- **Tables and folders:** a table row shows its name in mono and its approximate row count at the end, with Arabic count words (1,920 صفاً، 128,400 صف). A folder row shows its dashboard count.
- **Matching:**
  - Names only: dashboard titles, folder names, card titles, and table names. Search never reads a card's SQL or values.
  - Every word of the query must appear, in any order.
  - Arabic is folded before comparing:
    - tashkeel and tatweel are dropped
    - أ إ آ ٱ become ا, ة becomes ه, ى becomes ي, ؤ becomes و, and ئ becomes ي
    - a leading "ال" on a query word longer than 3 letters is ignored, so "مرتجعات" finds "المرتجعات"
  - Latin letters are compared without case, and `_` and `-` count as spaces, so "order items" finds `order_items`.
- **Ranking:**
  - Each query word scores 4 for the whole name, 3 for a name start, 2 for a word start, and 1 elsewhere.
  - A dashboard block ranks by its own score or its best card's, whichever is higher.
  - Ties go to the open dashboard, then to the shorter name, then to Arabic alphabetical order.
- **Highlight:** the matched letters are ink at 600 over the row's ink-2 name; mono names use 500. Weight, not colour, marks a match, so the accent stays for selection.
- **Selection:**
  - The first row is selected, the arrows wrap, and hovering moves the selection.
  - The selected row takes the raised panel and the inset 1px accent ring.
  - Semantics: a combobox input over a listbox, with `aria-activedescendant`.
- **Opening:** Enter or a click opens the result, and closing returns focus to the trigger.
  - A dashboard opens that dashboard.
  - A card opens its dashboard with the card scrolled into view and focused (`?card=<id>`). The focus ring marks it until focus moves on. The board has no selected-card state (PROJECT_PLAN 2.12).
  - A table opens the explorer at that table.
  - A folder opens the tree at that folder.
- **States:**
  - *Loading* (the first open of a page) shows five skeleton rows.
  - *Error* says "تعذّر تحميل قائمة البحث." and offers "إعادة المحاولة". It shows no machine code (the Editor-Only SQL Rule).
  - *No results* repeats the query, says search covers names only, and suggests a shorter word. Inside a tab, when other types match, it offers "عرض N في الكل". Viewers read "فيما تملك صلاحيته".
- **Footer (desktop):** ↑↓ تنقل، ↵ فتح، Tab النوع التالي، Esc إغلاق, and the result count at the end.
- **Sizes:** rows are 40px on desktop and 48px on phones, where the muted location is hidden.

### New ("جديد")
- **Who:**
  - Admins only. A viewer sees nothing in its place, and the search keeps its width.
  - Search never creates and runs no commands.
- **Button and menu:**
  - The button is a secondary "جديد" with a plus icon, or a 36px plus icon on phones.
  - The menu is 300px wide under the button, aligned to its inline-end edge, on the panel with a strong seam, a 6px radius, and 4px padding.
  - On phones the menu is a bottom sheet with a grab handle, 48px rows, and the scrim.
- **Items:** each item has an icon, a label, and a muted second line that says where the new thing will land.
  1. "لوحة جديدة", in the folder of the open dashboard. It opens the create dialog.
  2. "بطاقة في هذه اللوحة", for the open dashboard. It opens the card editor's new-card state.
  3. "مجلد جديد", in the current project. It opens the create dialog.

  On a screen with no open dashboard (the explorer, users), item 2 is disabled and its second line reads "افتح لوحة أولاً". The comp does not draw this state.
- **Keyboard:** ArrowDown on the button opens the menu and focuses the first item. The arrows move between items, Esc closes and returns focus to the button, and Tab closes.
- **Create dialog:**
  - A 420px modal: the title, then "الاسم", then "المجلد" as a select (for a dashboard).
  - "إنشاء" is primary and stays disabled while the name is empty, with the note "اكتب اسماً أولاً.". While saving, it reads "جارٍ الإنشاء".
  - A new dashboard opens empty. A new folder joins the tree last.
  - A failure shows the cause in one Arabic sentence, as card errors do, with no machine code.

### Period filter
- **Kind:** a filter of its own kind, first in the filter bar. It replaces the segmented 7/30/90 control in `dashboard-comp.html`.
- **Chip:**
  - The chip reads the muted "الفترة", the preset name, then its dates in muted text ("الفترة آخر 30 يوماً 7 نوفمبر – 6 ديسمبر").
  - A custom range shows its dates only ("الفترة 1 – 31 أكتوبر").
  - The open chip takes the accent border.
  - On phones the chip spans the row and hides the dates.
- **Popover:** 520px under the chip, aligned to its inline-start edge.
  - *Presets column (200px):* radio rows, each with its name and its dates muted below it. The checked row takes the accent wash.
  - *Custom column:* "من" and "إلى" as native date inputs (LTR, mono) and the primary "تطبيق التاريخين".
    - Both dates are required, and the start may not come after the end.
    - A broken rule shows one coral line and disables the button.
  - *Footer:* "تُقارن بـ <previous range>" and one line about the link:
    - a preset moves with the days
    - two dates stay fixed
  - The popover shows no SQL variables or values, for admins as for viewers (the Editor-Only SQL Rule). How the period is written in SQL lives in the card editor's filter-syntax hint (see "How the analyst writes it").
- **Applying:**
  - A preset applies at once and closes the popover. Custom dates apply with the button or Enter.
  - Every card that uses the period runs again and shows its skeleton meanwhile, and the freshness line says "جارٍ التحديث". Cards that do not use the period stay as they are.
- **Dates:** Gregorian months in Arabic with Western digits, joined by a spaced en dash: "7 نوفمبر – 6 ديسمبر", or "1 – 31 أكتوبر" within one month. The year appears only when a range spans two years.
- **Meaning:** "آخر N أيام" is today and the N − 1 days before it. The previous period is the N days before the start. A custom range of N days compares with the N days before it.
- **Phone:** a bottom sheet with 48px preset rows, the two dates side by side, and a full-width apply button.

### Not built in v1 (update)
Once built, the ⌘K trigger, the global "جديد", and the period control leave that list for the sections above.

## How the analyst writes it

The analyst learns this in the card editor, and nowhere else. When the dashboard has a period filter, the filter-syntax hint under the SQL block names its three variables and the exclusive end, after the line it already has, for example:

> الفترة تُكتب `{{period.start}}` و`{{period.end}}`، والنهاية هي اليوم الذي بعد آخر يوم. الفترة السابقة تبدأ من `{{period.prev_start}}`.

The variable names keep the syntax-param colour there, in LTR mono. The period popover, the dashboard, and every other screen show none of this.

`editor-comp.html` does not draw this line yet. Its card belongs to a v1 dashboard, which has no period filter (`DESIGN.md`, "Not built in v1"), so its SQL uses the plain `{{start}}` and `{{end}}` filters. The line joins the editor's hint when the period filter is built.

The dashboard declares one period filter:

```json
{ "name": "period", "label": "الفترة", "kind": "period", "default": "30d" }
```

The filter gives the SQL three dates:

| Variable | Value | For 7 November – 6 December |
| --- | --- | --- |
| `{{period.start}}` | the first day, inclusive | `2026-11-07` |
| `{{period.end}}` | the day after the last day, exclusive | `2026-12-07` |
| `{{period.prev_start}}` | the first day of the previous period | `2026-10-08` |

The previous period is `[prev_start, start)`. An exclusive end keeps `DATETIME` and `TIMESTAMP` columns correct without `23:59:59`.

A line chart:

```sql
SELECT DATE(created_at) AS day, SUM(total) AS revenue
FROM orders
WHERE created_at >= {{period.start}} AND created_at < {{period.end}}
GROUP BY day ORDER BY day;
```

A KPI with its comparison. This is what makes "مقابل" follow the period, as the owner asked:

```sql
SELECT SUM(CASE WHEN created_at >= {{period.start}} THEN total END) AS current_value,
       SUM(CASE WHEN created_at <  {{period.start}} THEN total END) AS previous_value
FROM orders
WHERE created_at >= {{period.prev_start}} AND created_at < {{period.end}};
```

The period always has a value (its default), so `[[ ... ]]` blocks that hold it always render.

## How the link carries it

- `?period=7d`, `30d`, or `90d` is rolling: the link shows the last N days on the day it is opened.
- `?period=2026-10-01..2026-10-31` is fixed.
- With no `period` in the link, the dashboard's default applies. An unreadable value also falls back to the default, without an error.
- "نسخ الرابط مع الفلاتر" copies the address as it stands.

## API and database needs (proposal)

1. **Filter kind `period`:**
   - Add it to `FilterKind` in `filters_json`, with a `default` field of `"7d"`, `"30d"`, or `"90d"`, used only by this kind.
   - For this kind, `multiple` is `false` and `allowed_values` is empty.
   - A dashboard has at most one period filter. A second one, or a missing or unknown `default`, returns `422 invalid_input`.
   - The struct keeps `deny_unknown_fields`.
2. **Run, export, and preview:**
   - The value travels like the others: `{ "filters": { "period": ["30d"] } }` or `["2026-10-01..2026-10-31"]`.
   - The server resolves it into three `VarKind::Date` binds named `<name>.start`, `<name>.end`, and `<name>.prev_start`. The template already accepts any trimmed name, so the lexer needs no change.
   - An unreadable value, or a start after the end: `422 invalid_input`.
   - The cache key must use the resolved dates, not "30d", or a rolling result goes stale across midnight.
3. **Search index:** `GET /api/v1/search/index`, for any signed-in user.
   - It returns the permitted projects, each with its folders (`id`, `name`), dashboards (`id`, `folder_id`, `title`), cards (`id`, `dashboard_id`, `title`, `chart_type`), and tables (`name`, `approx_rows`).
   - Tables come only for projects with `can_browse_tables`.
   - The browser filters locally, so typing costs no request. The index is fetched on the first open and again after a create.
   - Bounds: the explorer's catalog limits per project, and a written cap on cards per instance (for example 20,000).
   - When a project's database is unreachable, its tables are left out and the project carries `"tables_unavailable": true`.
   - The route writes no `query_logs` row.
4. **No API change:**
   - `?card=<id>` on the dashboard route is frontend only.
   - The recent list lives in the browser (`localStorage`, at most 8 items per user id).
   - Creating uses the existing `POST /admin/dashboards` and `POST /admin/folders`. A new folder takes `sort_order` = the largest in the project + 1.
5. **Translations:** any new error code needs its `errors.<code>` line in `ar.json`.

## Open questions

1. Which "today" a rolling period uses. Recommended: the project database's `CURDATE()`, the same day the analyst's own SQL sees, since the session follows the server time zone. The alternative is a time zone setting for the instance.
2. Whether a card that ignores the period should say so ("لا تتبع الفترة"). The server would have to report which filters a card's SQL uses. The comp only leaves such a card untouched while the others reload.
3. Whether a new dashboard starts with a period filter (default 30 days) or with none.
4. Whether the Metabase import maps relative date filters such as "past 30 days" onto this filter.
5. A per-project cap on search rows for people with many projects.
6. The disabled "بطاقة في هذه اللوحة" state on screens without a dashboard is described above but not drawn in the comp.

Note on the comp: the scrim is written as `backdrop-filter: brightness(.5)`. It is pixel-equivalent to the 50% black scrim in `DESIGN.md` and keeps a colour literal out of the page. The build uses the scrim token.
