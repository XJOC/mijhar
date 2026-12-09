# Query log: proposed rules and API needs

Status: a proposal from the design-querylog track, not a decision. The reference page is `docs/design/querylog-comp.html`. The design conversation moves the rules below into `DESIGN.md`; the manager moves the API and database needs into `PROJECT_PLAN.md`.

The owner was not asked about this screen. The proposal rests on these assumptions, each listed again as an open question at the end:
- The admin opens the screen for two reasons: a routine check ("is anything broken now?") and a complaint ("the revenue card shows an error").
- The default period is the last 7 days.
- A card is slow when its successful runs average at least half of its project's timeout.
- Editor runs are drafts and never raise attention.
- The layout is a triage queue, chosen by the designer from three dealt structures.

The screen uses only what `query_logs` stores today (user, project, card, source, duration, rows, status, error code, time), joined with the names of users, projects, cards, and dashboards. It needs no new column. The screen reads the error code only to pick its Arabic words; the code itself never shows.

## Proposed DESIGN.md changes

### Navigation

Add to the settings menu, last in the group المشاركة والمتابعة: **سجل الاستعلامات**, with a pulse-line icon (`navigation.md`).

### Components: Query log (new section)

The reference page is `docs/design/querylog-comp.html`. It is a triage queue, not a log dump: cards that need attention lead, each with its run history in one line, and the healthy cards follow in the same table.

- **Header:** the headline سجل الاستعلامات and a muted description of what is kept ("ويُحفظ 90 يوماً بلا نص الاستعلام"). At inline-end: the freshness line ("حُدّث 10:24", the time in mono) and a refresh icon button. While refreshing, the icon turns and the list shows its skeleton.
- **Filter bar:** under the header, on the ground, closed by a seam.
  - The period comes first, as the segmented control: 24 ساعة, 7 أيام, 30 يوماً, 90 يوماً. The default is 7 أيام. There is no custom range, because the log keeps 90 days only.
  - Then four filter chips in the filter-select style: الحالة, المصدر, المستخدم, المشروع. A chip with a value takes the strong-seam border; an open chip takes the accent border.
  - Status and source are multi-select menus with checkboxes. User and project are single-select menus with radios, and "الكل" first. Every option shows its run count for the period under the other filters, in mono at inline-end. Status options carry their dot and a one-line meaning ("رفضه مِجهَر قبل أن يصل إلى القاعدة").
  - The user menu has a search field that matches the name or the email, and lists users by run count. Its last option is "مستخدم محذوف", for runs whose user was deleted.
  - A card chip ("البطاقة الشحنات المتأخرة" with a close glyph) appears when the inspector's "كل تشغيلاتها في السجل" sets it. Clicking it removes the filter.
  - A quiet "مسح الفلاتر" closes the bar while any filter is set.
  - The menu is a 280px panel popover 6px under its chip, aligned to the chip's inline-start, with a strong-seam border. Arrow keys move through its options; Escape closes it and returns focus to the chip.
- **Filters in the URL:** `view`, `period`, `status`, `source`, `user`, `project`, `card`, and `sel` (the selected card key or run id), so a link reproduces the view.
- **Work area:** the list fills the width on the panel, and the 360px inspector sits at inline-end, separated by a seam. Below 1240px the inspector becomes the bottom sheet.
- **Tabs:** حسب البطاقة (default) and كل التشغيلات, tabs with the 2px accent underline, each with its count in mono small. At inline-end, a muted summary: "فشل 48 من 1,916 تشغيلاً".

#### By card

- **Columns:** البطاقة (the title at 14px 600, the path "المشروع › اللوحة" in 12px muted below it), الحالة (the state dot and word, then a 12px muted line), آخر التشغيلات (the run strip), التشغيلات (the count in mono, then "فشل 14" in muted when any failed), المدة (ث) (the average of successful runs, then "أطول 10.04"). The last two headers sort descending, then ascending, then back to the default order.
- **Row groups:** a group row "تحتاج انتباهاً" with its count and the hint "الأخطر أولاً: فشل متواصل، ثم المهلة، ثم البطء، ثم القطع", then the cards that need attention. Then "تعمل كما يجب" with its count and "الأكثر تشغيلاً أولاً". Group rows sit on a half step between panel and ground, with 13px 600 labels.
- **Groups without a card:** explorer runs form one row per project ("تصفح الجداول"), explorer exports another ("تصدير الجداول"), editor runs another ("تجارب المحرر"), and the runs of deleted cards one row per project ("بطاقات محذوفة", in muted weight 500).
- **Attention rules.** Checked in this order; the first rule that holds names the state:

  | State | Word | Colour | Rule | Second line |
  | --- | --- | --- | --- | --- |
  | failing | تفشل كل مرة | down | the last 3 runs or more failed (error, timeout, or blocked) | "منذ اليوم 09:12" |
  | timeout | تنتهي مهلتها | down | at least 2 timeouts, and at least 10% of the period's runs | "آخرها أمس 16:58" |
  | errors | أخطاء متكررة | down | at least 3 errors, at least 10% of runs, the last one within 24 hours | "آخرها …" |
  | slow | بطيئة | warn | successful runs average at least half the project's timeout | "فوق نصف المهلة" |
  | cut | نتيجتها مقطوعة | warn | a card's last run was truncated | "عند 5,000 صف" |

  Editor runs never raise a state. Explorer groups can be failing, timing out, erroring, or slow, but never cut, because a cut table export is expected. Inside the attention group, rows sort by this order, then by the latest run.
- **Rows outside the attention group** never claim more than they know. Each takes the prev dot and one of four words:
  - "سليمة": no run failed in the period. The second line is the last run as a relative time ("قبل 13 دقيقة").
  - "فشل عابر": some runs failed, but below every rule. The second line is the last failure ("آخره أمس 14:32").
  - "بلا تنبيه": editor drafts, which never raise attention, whatever failed.
  - "حُذفت": the runs of deleted cards.
- **The second group's heading** is "تعمل كما يجب", or "لا تحتاج انتباهاً" while a status filter is on, because a list filtered to failures cannot claim the cards work.
- **Nothing needs attention:** the attention group keeps its row, with a check glyph in up and "لا شيء يحتاج انتباهاً في آخر 7 أيام" (or "بهذه الفلاتر"), followed by what that means in one sentence.
- **The status filter** shows only cards with at least one run of that status, but their figures and strips stay whole, so a card is never judged on a slice of its runs. Every other filter narrows the figures.

#### The run strip

**The Run Strip Rule.** A card's history is drawn as its last 40 runs in one line, oldest at the left and newest at the right, inside an LTR wrapper like a chart's time axis. Each run is a tick: its height is the run's duration against the project's timeout (linear, a 4px floor, full height at the timeout), and its colour is its status: prev for ok, down for error, timeout, and blocked, warn for truncated. A failed run is drawn at least 40% of the strip's height, whatever its duration, because most errors fail in milliseconds and a failing streak must read as a coral block, not as stubs; 40% stays under the half-timeout line, so a fast failure never reads as slow. A dashed strong-seam line marks half the timeout. A card that fails every time reads as a row of coral ticks, a slow card pokes above the dashed line, and a timing-out card shows full-height coral ticks. The strip is never the only carrier of state: the row's dot and word say the same thing, and the strip has a text alternative ("آخر 40 تشغيلاً، فشل منها 14").

- **In the table:** 160 by 24px, 3px ticks on a 4px pitch.
- **In the inspector:** full width by 64px, 6px ticks, on the ground inside a 6px seam frame. The times of the first and last run sit under it, and a legend follows: نجح, فشل, مقطوع, the dashed "نصف المهلة 5 ث", and "الارتفاع: المدة حتى المهلة".
- **Hover:** a tick turns ink, and the tooltip (raised panel, strong-seam border, 6px radius) shows the day and time, the status and duration, and the user and source.
- **Click:** a tick opens that run in the inspector, with a way back to its card.
- **The selected run** in the inspector's strip takes an inset 1px accent ring around its column. A run opened from a card's strip keeps that card's row selected in the table.
- **The card's last edit:** when the card's `updated_at` falls between two runs of the inspector's strip, a 1.5px ink-2 rule stands between them, and the legend adds "تعديل البطاقة اليوم 09:08". It shows on the time axis what the edit note says in words.

#### Run by run

- **Columns:** الوقت (HH:MM:SS in mono), الحالة (the dot and word, and under it a short Arabic cause in 12px muted, such as "رفضته القاعدة"; a timeout needs none, because "انتهت المهلة" is its cause), ما شُغّل (the card or group title, then a source tag and the path), المستخدم, المدة (ث) (sortable), الصفوف. Numbers keep thousands separators; the run id does not.
- **Day rows:** "اليوم، 7 ديسمبر", "أمس، 6 ديسمبر", then the weekday and date, sticky under the column header. They are hidden while the list is sorted by duration.
- **Statuses:** نجح (prev), مقطوع (warn), خطأ, انتهت المهلة, محظور (down).
- **Paging:** 50 runs a page, with "1–50 من 1,916 تشغيلاً" and two buttons, الأحدث and الأقدم.

#### Inspector

- **Card detail:** the header (title, then type and path in muted), then the state dot and word with one sentence that explains it with figures ("فشل كل تشغيل منذ اليوم 09:12، وعددها 14. آخر تشغيل ناجح اليوم 08:20."). Then the causes in a seam frame on the ground: up to three, each the Arabic sentence from `errors.<code>` with its count at inline-end. The codes themselves never show (`DESIGN.md`, the Editor-Only SQL Rule). When the card was edited shortly before a failing streak began, a warn line with an edit glyph says so ("عُدّلت البطاقة اليوم 09:08، وفشلت كل تشغيلاتها بعد التعديل."). Then the actions: the primary "فتح في المحرر" and "فتح اللوحة" at equal widths. Then the strip, the meta list (التشغيلات، فشلت، متوسط المدة، أطول مدة، المستخدمون، المصادر، مهلة المشروع), the last six runs as buttons (time, user, status), and the link "كل تشغيلاتها في السجل (49)", which switches to the run list filtered to the card.
- **Run detail:** a quiet back button to the card, when the run was opened from one. Then the title and "تشغيل اليوم 10:21:07", the status with one sentence ("أعاد 434 صفاً في 0.27 ث.", "أُوقف عند مهلة المشروع، 10 ث، ولم يُعد نتيجة."), and the error frame with the run's Arabic sentence. Then a note on the SQL, from the card's `updated_at`:
  - not edited since the run: "السجل لا يحفظ نص الاستعلام. لم تُعدَّل البطاقة بعد هذا التشغيل، فما يفتحه المحرر هو ما شُغّل."
  - edited since the run: "... عُدّلت البطاقة اليوم 09:08 بعد هذا التشغيل، فما يفتحه المحرر قد يختلف عمّا شُغّل."

  Then the actions, then the meta list (الوقت، المصدر، المستخدم with the email in mono، المشروع، المدة، الصفوف، مهلة المشروع، رقم السجل), and the card's strip around this run, with the run ringed.
- **Groups without a card:** the explorer row notes that the log keeps no table name. The editor row says its failures are part of writing. Their action is a secondary "فتح المستعرض" or "فتح المحرر". Deleted cards have no action.
- **Motion:** content swaps fade in and rise 6px over 200ms, and the panel scrolls back to the top.

#### States

- **Loading:** skeleton rows in the card table's shape (a title bar and a path bar, a state bar, a 160 by 20px strip block, two figure bars) and a skeleton inspector. The tab counts are blank, and the summary reads "جارٍ التحميل".
- **First install, no runs:** no filter bar and no tabs. The list holds "لم يُشغَّل أي استعلام بعد", what will be recorded and what is not (cache hits, anything older than 90 days), three numbered steps, and "إضافة مشروع" (primary) with "فتح اللوحات".
- **No match:** "لا تشغيلات بهذه الفلاتر في آخر 7 أيام", with "مسح الفلاتر" and, below 90 days, "آخر 90 يوماً". The inspector closes.
- **Load error:** "تعذّر تحميل السجل", the cause in one Arabic sentence, and "إعادة المحاولة", with no machine code. The inspector closes.

#### Phone (760px and below)

- The page scrolls as one document under the sticky 52px top bar, and the settings menu is in the drawer.
- The period control spans the width, and the four chips share two rows of two.
- The tabs share the width. The summary hides.
- **Card rows** take three lines: the title and the state word; the path and the state's second line; the counts ("134 تشغيلاً · فشل 14 · 0.42 ث") and a 140px strip at inline-end.
- **Run rows** take three lines: the title and the status; the source tag, path, and time; the user, duration, and rows.
- The list switches to these rows whenever it is narrower than 640px (a container query), not only on phones.
- Tapping a row opens the inspector as the bottom sheet (82vh, grab handle, close button, the scrim as `backdrop-filter: brightness(.5)`). Filter menus open as bottom sheets with a title and a close button, and 44px options.

## API and database needs (proposal)

- **Route:** `/settings/query-log` in the web app, admin only, with the filters in the query string as above. `/admin/query-log` redirects to it (`navigation.md`).
- **`GET /api/v1/admin/query-logs`** (admin only): one page of runs, newest first or by duration.
  - Parameters: `period` (`24h`, `7d`, `30d`, `90d`), `status` and `source` (comma lists), `user` (an id, or `0` for deleted users), `project`, `group` (a group key, below), `sort` (`time` or `duration`), `cursor`, and `limit` (50, at most 200).
  - Each row: `id`, `created_at`, `status`, `error_code`, `source`, `duration_ms`, `row_count`, the user (`id`, `name`, `email`) or null, the project (`id`, `name`, `query_timeout_ms`), and the card (`id`, `title`, `chart_type`, `dashboard_id`, `dashboard_title`, `folder_name`, `updated_at`) or null. Plus `total` and `next_cursor`.
- **`GET /api/v1/admin/query-logs/groups`** with the same filters: one entry per group, with `key`, the card or the source and project, and these figures over the period under every filter but status:
  - `runs`, `failed`, `errors`, `timeouts`, `truncated`, `avg_ok_ms`, `max_ms`, `users`, runs per source, runs per error code
  - `last_run_at`, `last_ok_at`, `last_failure_at`, `last_timeout_at`, `streak`, `streak_started_at`
  - `state` (one of the five, or null), computed by the server in one place
  - `strip`: the last 40 runs as `[id, created_at, status, duration_ms]`
  - `matches_status`: whether any run matches the status filter

  The response also carries `facets`: the run count of every status, source, user, and project value under the other filters, for the menus.
- **`GET /api/v1/admin/query-logs/{id}/around`:** the run and the 40 runs of its group around it, for the run detail's strip.
- **Group keys:** `w<widget_id>` for a card; `explorer:<project_id>`, `export:<project_id>`, and `editor:<project_id>` for runs without a card; `deleted:<project_id>` for dashboard runs whose card was deleted (`widget_id` null). An export whose card was deleted cannot be told from a table export, so it falls under `export:<project_id>`.
- **Indexes,** in a new migration (`001_init.sql` stays untouched): `(widget_id, created_at)`, `(user_id, created_at)`, and `(project_id, created_at)`, next to the existing `created_at` index.
- **Memory:** the aggregates are one `GROUP BY` in SQLite, and the strips come from `ROW_NUMBER() OVER (PARTITION BY group ORDER BY created_at DESC)` with 40 or fewer rows per group. A group list has a written limit (500 groups), and the run list is paged, so nothing reads the whole log into memory.
- **Times:** `created_at` is stored in UTC. The screen shows the browser's local time, and "اليوم" and "أمس" follow the browser's day.
- **Strings:** the five state words and their second lines, the five status words and their meanings, and the four source names go into `ar.json`. The error messages reuse `errors.<code>`. The list's short causes are new strings, `querylog.cause.<code>`, for `query_failed` ("رفضته القاعدة"), `source_unavailable` ("القاعدة لم تستجب"), `sql_not_select` ("ليس استعلام قراءة"), `sql_multiple_statements` ("أكثر من استعلام"), and `sql_unsupported` ("تعذّر فهم الاستعلام"). Each must fit the 128px status column. A code without one shows the status word alone. A load failure uses the existing `internal` code; no new error code is needed.
- **Optional new column (not needed by the comp):** `target TEXT` on `query_logs`, the table name of an explorer or explorer-export run. With it, "تصفح الجداول" could split into one row per table, so a slow table shows up the way a slow card does. Without it, explorer runs group by project only, and the inspector says so.

## Open questions

1. When does the admin open this screen, for a routine check, after a complaint, or both? The default view is built for both.
2. Is "half the project's timeout" the right line for slow, or should it be a fixed number of seconds?
3. Should the default period be 24 hours instead of 7 days?
4. Should a card whose result is cut need attention, or only appear in the status filter?
5. Should the log store the explorer's table name (the optional `target` column)?
6. Cache hits are not logged, so run counts are not view counts. Is that clear enough from the empty state's sentence, or should the header say it too?
