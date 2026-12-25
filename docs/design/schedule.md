# Scheduled reports: proposed rules

Status: **proposal**, from the `design-schedule` track. The reference page is `docs/design/schedule-comp.html`. Nothing here is in `DESIGN.md` or `PROJECT_PLAN.md` yet: the design conversation moves the rules into `DESIGN.md`, and the manager moves the API and server needs into the plan.

The screens live inside the dashboard world unchanged: graphite panels, 1px seams, no shadows, one working accent, Alyamama with JetBrains Mono for figures. The comp's clock is Sunday 6 December 2026, 9:34, Riyadh time, and all its data is sample data.

## What this proposal assumes

The track ran without the owner in the conversation, so these answers come from `PROJECT_PLAN.md`, `PRODUCT.md`, and `DESIGN.md`, not from the owner. Each is also an open question at the end.

1. **Who schedules:** admins only. Viewers receive reports and never see the "جدولة" button or the list. The plan gives every other management task to admins (`/admin/*`).
2. **Who receives:** active Mijhar users who may open the dashboard's folder. No outside addresses. An email is a copy of the data, and the folder permission is the only thing that decides who may see it.
3. **Channel:** email, through the organization's own SMTP server. Without SMTP settings the feature is off and says how to turn it on. Nothing goes through an outside service ("Respect the host").
4. **Format:** no chart images. Figures, bar lists drawn with table cells, short tables, and a link that opens the dashboard at the report's exact dates.
5. **Layout:** a list of schedules with the selected one in the inspector, and an editor beside a live preview of the email. The designer picked it from three dealt layouts (see the closing report).

## Why the report has no chart images

Drawing a chart on the server needs one of two things, and neither fits Mijhar:

- **A headless browser** to run Chart.js. That is a second program of 150 to 300 MB beside the binary, and 100 MB or more of memory for each render. It breaks the single binary and the 50 MB target.
- **A Rust chart stack:** a plotting crate, a rasteriser, an Arabic text shaper, and bundled fonts. That is three or four crates outside section 3. It is also a second chart renderer that must match Chart.js and every chart rule in `DESIGN.md` (axes, Arabic dates, RTL labels, the palette), and it would drift.

The images would also arrive badly. Outlook and many company mail servers block images by default, screen readers get nothing but alt text, and a 600px chart shrinks to unreadable labels on a phone.

What the email shows instead is enough for the job "know this week's numbers without opening anything":

- a KPI's figure, its change, and the previous value
- a bar or pie card's top five and "أخرى", as bars drawn with table cells (they render in Gmail, Outlook, and Apple Mail)
- a line or area card's last seven points, drawn the same way
- a table's first five rows and four columns, in the order and with the names the card shows them; a hidden column stays out

Every card links to the dashboard, which opens at the report's dates and shows the full chart.

## Proposed DESIGN.md sections

### Scheduled reports
A scheduled report sends one dashboard's cards by email on a fixed rhythm, with fixed filter values. Admins create and manage reports; recipients are Mijhar users who may open the dashboard's folder.

**The Schedule Sentence Rule.** A schedule is always stated as one Arabic sentence built from its settings: "يصل كل يوم أحد الساعة 8:00 صباحاً إلى 6 أشخاص، بأرقام آخر 7 أيام حتى أمس." The settings are ink at 600, and the joining words are muted, as in the 14px sentence style. The time is mono. The sentence heads the inspector, composes live under the editor's title, and closes the email as "يصلك ...". A paused schedule starts with "موقوف. كان يصل ...". With no recipients, the sentence drops "إلى ..." and ends "لم يُضف إليه أحد بعد."

**The Delivery Record Rule.** Every schedule shows its last send's result as a dot and a word, never colour alone:
- أُرسل: green.
- أُرسل ناقصاً: amber, word in warn.
- لم يُرسل: coral, word in down.
- جارٍ الإرسال: amber, pulsing.
- موقوف: muted.
- لم يُرسل بعد: muted, with no dot colour.

A send that did not fully arrive names its cause, says what to do, and offers the action in place.

**The No-Empty-Report Rule.** A report whose every card failed is not sent. A report with some failed cards is sent, and each failed card says so in its place.

**The Same-Numbers Link Rule.** The email's links carry the report's resolved dates (`?period=2026-11-29..2026-12-05`), never the rolling preset, so the dashboard shows the numbers the email showed.

### Entry from the dashboard
- **Button:** admins see "التقارير المجدولة" in the dashboard's "…" menu (the title-row order in `navigation.md`), with an envelope icon and a mono count of this dashboard's reports in a 20px pill. It opens the menu below. Viewers see nothing in its place.
- **Menu:** a 340px panel under the button, aligned to its inline-end edge (a bottom sheet on phones). It has:
  1. the heading "تقارير هذه اللوحة"
  2. one row per report: name, the short cadence with recipients ("أسبوعياً، الأحد، 8:00 ص، إلى 6 أشخاص"), and the delivery status
  3. after a seam, "جدولة جديدة بهذه الفلاتر", with the current filter values on its second line

  A report row opens the list with that report selected. The last item opens the editor with the dashboard fixed and the filter values on screen copied in.

### List
- **Where:** "التقارير المجدولة" in the settings menu, group المشاركة والمتابعة, after "الروابط العامة", for admins, at `/settings/reports` (`navigation.md`). The rail's الإعدادات carries a coral dot while any last send failed. When any report's last send failed, the item shows a coral dot and the count at inline-end, with an `aria-label` such as "تقرير واحد لم يُرسل".
- **Header:** the title, then a muted line with the sender address (mono, LTR) and the instance time zone: "تصل بالبريد من reports@… بتوقيت الرياض (+03:00)". "تقرير جديد" is the one primary.
- **Filter:** a segmented control: "الكل", "تحتاج انتباهاً" (last send failed or partial), and "موقوفة", each with a mono count. "مرتبة بموعد الإرسال التالي" sits beside it in muted text.
- **Table:** a seamed panel with four columns, each cell two lines. The time and the recipients share one column, because five columns did not fit beside the 360px inspector at 1280px without cutting the report's name, and "8:00 ص، إلى 6 أشخاص" reads as part of the schedule, as in the sentence:
  - التقرير: the name at 600, then the folder › dashboard path in muted text.
  - الموعد والمستلمون: the cadence ("أسبوعياً، الأحد"), then the time and recipients ("8:00 ص، إلى 6 أشخاص").
  - آخر إرسال: the status, then the time.
  - التالي: the day, then the time. A paused report reads "موقوف".

  Rows sort by next send, paused last. Dates use a short form: اليوم، أمس، غداً, or "13 ديسمبر", with the year only when it differs. A row is a 2-line row with grid rules; hover takes the raised panel. The selected row takes the raised panel and an inset 1px accent ring. The name is the row's button. The arrow keys move between rows.
- **Phone:** each row is a stacked block that leads with delivery: the status at start and the last-send time at end, then the name at 600, then "أسبوعياً، الأحد، 8:00 ص · 6 أشخاص" at weight 500 in ink-2. On a phone the admin is checking whether reports arrived, so the result comes first. The segmented control spans the width.

### Inspector for a report
The 360px end column, as a bottom sheet at 1240px and below (it opens when a row is chosen). From top to bottom:
1. **Head:** the name (16px, 600), the project › folder › dashboard path as a muted link to the dashboard, the schedule sentence, and a tag for each non-period filter value ("المدينة: الرياض").
2. **Actions:** three secondary buttons at equal widths: "أرسل الآن", "تعديل", and "إيقاف مؤقت" (or "استئناف"). "أرسل الآن" is disabled while paused or sending.
3. **Send-now confirmation, in place:** "سيصل الآن إلى 6 أشخاص بأرقام 29 نوفمبر – 5 ديسمبر. لا يتغير موعده التالي." with the primary "إرسال الآن" and "إلغاء". A manual send never moves the next scheduled send.
4. **Problem block,** when the last send was not fully delivered: a 6px panel with a full 1px border and a 7% wash in coral (failed) or amber (partial). It holds:
   - an alert icon and the result word as its heading
   - the cause in a sentence
   - "ماذا تفعل:" and the fix
   - the actions

   It shows no machine code: the cause and the fix are the whole message (`DESIGN.md`, the Editor-Only SQL Rule).

   The causes the comp draws:

   | Cause | Result | Actions |
   | --- | --- | --- |
   | The project's database did not answer in three attempts, so every card failed | لم يُرسل | "اختبار اتصال المشروع" (shows "الاتصال يعمل الآن" in place), "أعد الإرسال الآن" |
   | One card's query exceeded the project's timeout | أُرسل ناقصاً | "فتح البطاقة في المحرر", "كيف وصل" |
   | The mail server rejected one address twice in a row | أُرسل ناقصاً | "إزالة … من المستلمين" |

   The block leaves once the next send fully arrives.
5. **Meta list:** الإرسال التالي (or "موقوف منذ …"), البطاقات (6 من 7), أنشأه (name, date).
6. **آخر الإرسالات:** the last five runs, each with its time, a status, and a muted detail line:
   - "وصل إلى 6 من 6"
   - "فشلت «الإيرادات اليومية»، ووصل إلى 3 من 3"
   - "رُفض عنوان واحد، ووصل إلى 2 من 3"
   - "3 محاولات: 9:00 ص، 9:10 ص، 9:20 ص"

   Manual sends add "· يدوياً". A footnote says the record is kept 90 days.
7. **المستلمون:** name and mono LTR email per line. A rejected address carries an amber "عنوانه مرفوض". A recipient who stopped the report from the email stays listed, muted, with "أوقف وصوله إليه" and the email struck through.
8. **"معاينة البريد":** opens the email alone (see below).
9. **Danger zone:** "حذف التقرير المجدول", with "يتوقف وصوله إلى 6 أشخاص، ويُحذف سجل إرساله." A 420px dialog confirms. It says the dashboard and its cards are not deleted, and that this cannot be undone.

### Editor
A workbench like the card editor: no tree above 760px, a breadcrumb back to the list, and a two-column body.
- **Header:**
  - the title ("جدولة «مبيعات الشهر»" for a new report, the name when editing) and the sample-data tag
  - the schedule sentence under it, live, with `aria-live="polite"`
  - at inline-end: the status note, "إلغاء", and the primary "حفظ الجدولة"
- **Settings column:** 400px (340px at 1240px and below) on the panel. Groups are separated by seams, each with a 13px ink-2 heading. Inputs and segmented controls sit on the ground colour.
  1. *التقرير:* "اللوحة" as a select of permitted dashboards. It is fixed when the editor opened from a dashboard or edits an existing report. "الاسم" defaults to the dashboard title, with the hint "يبدأ به عنوان البريد، ويليه تاريخا الفترة."
  2. *الموعد:*
     - a segmented control: يومي، أسبوعي، شهري
     - the days as a 4-column grid of 32px toggles (40px on phones): any number for daily, one for weekly
     - for monthly, "اليوم من الشهر" as a select of 1 to 28 and "آخر يوم"
     - "الساعة" as a select of the 24 hours
     - the time-zone hint
     - "المواعيد القادمة": the next three sends
  3. *المستلمون:*
     - **Picker:** a combobox over the instance's users. Users who may not open the folder are listed dimmed and unselectable, with "لا يملك صلاحية «المبيعات»".
     - **Unknown email:** typing an email that is no user says "التقارير تصل لمستخدمي مجهر وحدهم، فأضفه من «المستخدمون» أولاً."
     - **List:** chosen people are rows with name, mono email, and a remove icon. The admin is added first, as "(أنت)".
  4. *قيم الفلاتر:*
     - **Period:** the period chip from `find.md`, unchanged, opening the same popover. Like it, the popover shows no SQL variables or values. Inside a report, the popover's link line becomes "تتقدم «آخر 7 أيام» مع كل إرسال." for a preset and "التاريخان ثابتان، فكل تقرير يحمل الأرقام نفسها." for two dates.
     - **Send day:** for a preset, a checkbox "استبعد يوم الإرسال", on by default, with the hint "التقرير يصل قبل اكتمال يومه، فلا يُحسب. تقرير الأحد 13 ديسمبر سيغطي 6 – 12 ديسمبر."
     - **Other filters:** each of the dashboard's other filters as its chip.
  5. *البطاقات:* the dashboard's cards as a checklist, each with its type icon and how it appears in the email:
     - مؤشر: الرقم والمقارنة
     - خطي: آخر 7 قيم، أشرطة أفقية
     - أعمدة: أعلى 5، أشرطة أفقية
     - جدول: أول 5 صفوف وأول 4 أعمدة

     A card added to the dashboard later joins the report, because the report stores the cards it leaves out.
- **Preview:**
  - **Bar:** "معاينة بأرقام اليوم، كما لو أُرسل الآن", a segmented "الجوال | الحاسوب" (375px or 600px frame), and the secondary "أرسله إليّ تجريبياً".
  - **Frame:** the inbox line first (sender, time, subject, preheader), then the email.
  - **Live:** every change re-renders it, and a block whose content changed takes a 0.7s accent wash that fades out.
- **Saving:**
  - Save is disabled only while the name is empty, there are no recipients, no card is chosen, or no day is chosen, and the note says which.
  - A new report's note reads "لن يُرسل شيء قبل الحفظ."
  - A test send's note reads "أُرسلت نسخة إلى badr@… الساعة 9:35 ص. لم تصل لغيرك."
  - Saving returns to the list with the report selected.
- **Phone:**
  - tabs "الإعداد | معاينة البريد" under the header
  - the frame at full width
  - a sticky bottom bar with the note, "إلغاء", and "حفظ الجدولة"

### The report email
- **Palette:** always the light palette, whatever the reader's theme, because the mail client and not Mijhar decides the reader's theme. Clients with a dark mode recolour it themselves. The accent is the light accent.
- **Width:** at most 600px, in one column. On phones it fills the width with no outer gutter.
- **Head:**
  - the product name at 600 with the project name muted
  - the report name (22px, 600)
  - the period line ("آخر 7 أيام حتى أمس: 29 نوفمبر – 5 ديسمبر")
  - the comparison and filter line ("مقابل 22 – 28 نوفمبر، المدينة: كل المدن")
  - the one primary button, "افتح اللوحة بهذه الأرقام"
- **KPIs:** seamed cells, two per row while each figure has at most seven characters. A longer one takes the whole row, because it cannot wrap and half a phone would lose its digits; an odd cell spans both. Each has:
  - the title in ink-2 at 500
  - the 22px mono figure and its unit
  - the delta, then "مقابل" and the previous value
- **Bar lists:** a row per value: the label at start and the mono value with its unit at end, then an 8px bar on a grid-coloured track. "أخرى" takes the prev grey.
- **Tables:** 13px, with the id column muted mono and the amounts end-aligned. Under the table: "أول 5 صفوف من 50، وفي اللوحة عمود آخر. الجدول كاملاً في اللوحة".
- **A failed card:**
  - a coral dot with "تعذّرت وقت الإرسال" on its own line
  - then the cause in plain words, "فلم تُضمَّن أرقامها."
  - and "افتحها في اللوحة"
- **Foot:**
  - the schedule sentence in the second person
  - "أضافك إليه بدر العمري. أوقف وصوله إليّ"
  - "أُعدّ اليوم الساعة 8:00 ص من مشروع «المتجر الإلكتروني». بواسطة مجهر"
- **Subject and preheader:** the subject is "<name>: <dates>". The preheader is the first KPI with its change ("الإيرادات 339,614 ر.س، أعلى بـ 6.5% من 22 – 28 نوفمبر"), so the number reads from the inbox list. Mail clients show both as plain right-to-left text, where a leading "+" or "−" is moved to the wrong side of the figure. So the change is a word ("أعلى بـ" or "أقل بـ"), never a sign, in the subject, the preheader, and the text part.
- **Amounts:** shown as "ر.س" after the figure. The embedded riyal SVG is not used in email, because Gmail and Outlook drop inline SVG and an image would be blocked. This is the one place the riyal rule changes.

### The email on its own
"معاينة البريد" in the inspector and "كيف وصل" in a partial-send block open the email by itself:
- a 52px bar with a back button, the title, and the sample-data tag. The title is "«مبيعات الرياض اليومية» كما وصل إلى نورة القحطاني، اليوم 7:00 ص", or "بأرقام اليوم، كما سيصل" before the first send.
- the frame at 600px on desktop and the full width on phones

For a report whose database is down, the preview shows every card failed, and the title says it would not be sent that way.

### States
- **List loading:** five skeleton rows in the table's shape, and a skeleton inspector head. The filter control is hidden.
- **List error:** "تعذّر تحميل التقارير المجدولة." with "لم يرد الخادم. التقارير نفسها تُرسل في مواعيدها، فهذا لا يوقفها." and "إعادة المحاولة", with no code line. The inspector column is removed.
- **Empty:** "لا تقارير مجدولة بعد." It explains what a scheduled report is with the "مبيعات الشهر" example and says the easiest path is the dashboard's "جدولة". The button opens a dashboard.
- **Filter with no rows:** "كل التقارير وصلت في آخر موعد لها." or "لا تقارير موقوفة.", with "عرض الكل".
- **Mail not configured:** "البريد غير مُعدّ في هذه النسخة." It explains that the instance sends through the organization's own mail server, and that whoever installed Mijhar sets it up as the install guide describes. It names no variables and shows no configuration: that belongs in the install guide (the Editor-Only SQL Rule in `DESIGN.md`). "تقرير جديد" is disabled.
- **Sending:** the row and the inspector show "جارٍ الإرسال", the history gains a pending line, and the send and pause buttons are disabled.

## How the server sends it (proposal)

### Configuration
| Variable | Meaning |
| --- | --- |
| `SMTP_URL` | `smtps://host:465` (TLS) or `smtp://host:587` (STARTTLS). No credentials in the URL. |
| `SMTP_USER`, `SMTP_PASSWORD` | Optional, for servers that need authentication. Never logged. |
| `REPORTS_FROM` | The sender address. |
| `REPORTS_UTC_OFFSET` | The instance's clock for schedules, a fixed offset such as `+03:00`. `chrono::FixedOffset` covers it with no new crate. A zone with daylight saving would need `chrono-tz` (open question). |

Without `SMTP_URL` the feature is off: `GET /admin/mail` returns `{ "configured": false }`, and create, send, and test return `409 mail_not_configured`.

### Library
SMTP needs a client crate outside section 3: `lettre`, with default features off and only `smtp-transport`, `tokio1-rustls-tls`, and `builder`. It brings STARTTLS, authentication, MIME, and RFC 2047 encoding for Arabic subjects. Writing that by hand is not worth the risk. It needs an approval line in section 3.

### The scheduler in `main.rs`
- **Startup:** `schedule::spawn(pool, state)` sits beside `cleanup::spawn` in `serve()`. It is one task on the existing runtime, with no thread of its own, ticking every 60 seconds with `MissedTickBehavior::Delay`.
- **Each tick:**
  - It reads at most 10 due schedules (`next_run_at <= now`, not paused), oldest first.
  - For each, it records a run as `sending` and writes the next `next_run_at` before sending, so a crash never sends twice.
  - It sends the due schedules one after another. Each card's query takes the shared query semaphore like any other run, so reports never take all four slots from people.
- **Late and missed sends:** a schedule found up to 6 hours late (the server was down) sends at once. Older ones are recorded as `missed` and moved to their next time.
- **Retries:** connection and timeout failures (`smtp_unavailable`, `source_unavailable`, or a report whose every card timed out) are retried twice, 10 minutes apart, inside the same run (`attempts`). Authentication and configuration failures are not retried.
- **Permissions at send time:** recipients who are no longer active, or may no longer open the folder, are skipped and counted. The cards run with the project's read-only user, as on the dashboard. The content is the same for everyone, so the email is rendered once.
- **Delivery:** one message per recipient, `To:` that person only, so a rejected address is known and nobody sees the list.

### Rendering, within the memory rules
Each card goes through `template.rs`, `guard.rs`, and `executor.rs` with the project's limits and the schedule's filter values. Rows are read one at a time and nothing keeps a `Vec` of rows:

| Card | What the renderer keeps |
| --- | --- |
| KPI | the first row |
| Bar and pie | a 5-slot top list and a running sum for "أخرى" |
| Line and area | a ring buffer of the last 7 rows |
| Table | the first 5 rows, then a count until `max_rows` ("أكثر من 5,000" when cut) |

- **Email size:** the HTML is written into one buffer capped at 256 KB, with a plain-text part beside it (`multipart/alternative`).
- **Fonts:** an `@font-face` for Alyamama and JetBrains Mono served from the instance's own URL. Apple Mail uses them; Gmail and Outlook fall back to `Tahoma, "Segoe UI", sans-serif`.
- **Nothing remote:** no remote images and no tracking.
- **Logging:** each card run writes a `query_logs` row with source `schedule` and no user.

### Period
- **Rolling presets:** resolved with "today" = the send day in `REPORTS_UTC_OFFSET`, or the day before when `exclude_send_day` is on.
- **Links:** they carry the resolved dates (the Same-Numbers Link Rule).
- **Preview:** it uses the same resolution with the current time.

## API and database needs (proposal)

### Migration `003_schedules.sql`
```sql
CREATE TABLE report_schedules (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    dashboard_id INTEGER NOT NULL REFERENCES dashboards(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    cadence TEXT NOT NULL CHECK (cadence IN ('daily', 'weekly', 'monthly')),
    -- bit 0 = Sunday ... bit 6 = Saturday; daily: one or more, weekly: exactly one, monthly: 0
    weekdays INTEGER NOT NULL DEFAULT 0 CHECK (weekdays BETWEEN 0 AND 127),
    -- monthly only: 1 to 28, or -1 for the last day of the month
    month_day INTEGER CHECK (month_day = -1 OR month_day BETWEEN 1 AND 28),
    hour INTEGER NOT NULL CHECK (hour BETWEEN 0 AND 23),
    -- values by filter name, the shape of `filters` in POST /widgets/:id/run
    filters_json TEXT NOT NULL DEFAULT '{}',
    exclude_send_day INTEGER NOT NULL DEFAULT 1,
    -- widget ids left out, so a card added later joins the report
    hidden_widgets_json TEXT NOT NULL DEFAULT '[]',
    paused_at TEXT,
    -- null while paused
    next_run_at TEXT,
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_report_schedules_next ON report_schedules(next_run_at);

CREATE TABLE report_recipients (
    schedule_id INTEGER NOT NULL REFERENCES report_schedules(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    -- set when the recipient stopped the report from the email
    left_at TEXT,
    PRIMARY KEY (schedule_id, user_id)
);

CREATE TABLE report_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    schedule_id INTEGER NOT NULL REFERENCES report_schedules(id) ON DELETE CASCADE,
    trigger TEXT NOT NULL CHECK (trigger IN ('schedule', 'manual', 'test')),
    status TEXT NOT NULL CHECK (status IN ('sending', 'sent', 'partial', 'failed', 'missed')),
    error_code TEXT,
    -- [{ "widget_id": 5, "code": "query_timeout" }]
    failed_widgets_json TEXT NOT NULL DEFAULT '[]',
    rejected_user_ids_json TEXT NOT NULL DEFAULT '[]',
    sent_count INTEGER NOT NULL DEFAULT 0,
    recipient_count INTEGER NOT NULL DEFAULT 0,
    attempts INTEGER NOT NULL DEFAULT 1,
    started_at TEXT NOT NULL DEFAULT (datetime('now')),
    finished_at TEXT
);
CREATE INDEX idx_report_runs_schedule ON report_runs(schedule_id, started_at DESC);
```
- **JSON fields:** each is read and written through a `serde` struct with `deny_unknown_fields`, as AGENTS.md requires.
- **Cleanup:** the hourly task deletes `report_runs` older than 90 days, like `query_logs`.
- **Query logs:** `query_logs.source` needs `'schedule'`. SQLite cannot alter a `CHECK`, so the same migration rebuilds `query_logs`. The query-log screen in `querylog.md` then gains a fifth source, "تقرير مجدول", in its source menu and tags; its runs have no user.

### Routes
All are admin-only and follow the `/admin/*` rules: full `PUT`, no `PATCH`, and `422 invalid_input` on bad input.

| Route | Does |
| --- | --- |
| `GET /admin/mail` | `{ "configured": true, "from": "reports@…", "utc_offset": "+03:00" }` |
| `GET /admin/schedules` | Every report with `next_run_at` and a `last_run` summary, for the list |
| `GET /admin/schedules/:id` | The report, its recipients with their state, and its last 20 runs |
| `POST /admin/schedules` | Create (`201`) |
| `PUT /admin/schedules/:id` | Full update, including `paused` (`200`) |
| `DELETE /admin/schedules/:id` | Delete with its runs (`204`) |
| `POST /admin/schedules/:id/send` | Start a manual run (`202` with the run). It does not move `next_run_at`. |
| `POST /admin/schedules/test` | Body: an unsaved report. Sends to the caller only (`202`). |
| `POST /admin/schedules/preview` | Body: an unsaved report. Returns `{ "subject", "preheader", "html" }` rendered by the same Rust code that sends, so the preview is the email. The editor shows it in a sandboxed `iframe`. |
| `GET /schedules/:id/leave`, `POST /schedules/:id/leave` | For a signed-in recipient: confirms and sets `left_at`. The email's "أوقف وصوله إليّ" and its `List-Unsubscribe` header point here. |

The report shape:

```jsonc
{ "id": 1, "dashboard_id": 11, "name": "مبيعات الشهر",
  "cadence": "weekly", "weekdays": [0], "month_day": null, "hour": 8,
  "filters": { "period": ["7d"], "city": [] }, "exclude_send_day": true,
  "hidden_widgets": [], "recipients": [1, 2, 3, 4, 5, 6], "paused": false,
  "next_run_at": "2026-12-13T08:00:00",
  "last_run": { "status": "sent", "trigger": "schedule", "started_at": "2026-12-06T08:00:00",
                "sent_count": 6, "recipient_count": 6, "attempts": 1 } }
```

### Validation
Each rule returns `422 invalid_input` unless it names another code:
- The name is not empty.
- `weekdays` fits the cadence. `month_day` is present for monthly reports and only for them.
- There is at least one recipient, and at most 50.
- Every recipient is active and may open the folder. Otherwise: `422 schedule_recipient_forbidden`.
- At least one card stays in the report.
- Every filter name belongs to the dashboard, and the values pass the run rules.
- At most 200 reports per instance. A request over the cap: `409 conflict`.

### New error codes
Each needs its `errors.<code>` line in `ar.json`:
- `mail_not_configured`
- `smtp_unavailable`
- `smtp_auth_failed`
- `smtp_recipient_rejected`
- `report_all_cards_failed`
- `schedule_recipient_forbidden`

### Bounds
| What | Bound |
| --- | --- |
| Reports per instance | 200 |
| Recipients per report | 50 |
| Due reports per tick | 10 |
| One email | 256 KB |
| Runs kept | 90 days |
| Rows kept per card | 1, 5, or 7, as in the rendering table |

## Open questions
1. **Recipients outside Mijhar.** Assumed no: only users who may open the folder. A partner or an owner without an account would need an allowed address list per report, and the data then leaves the permission model.
2. **Viewers subscribing themselves.** Assumed no: admins only. A viewer could be allowed to add only themselves to an existing report.
3. **Other channels.** Slack, Teams, or WhatsApp need outbound internet from the server. Email through the organization's own server needs none.
4. **Calendar presets.** The period filter has rolling 7, 30, and 90 days only. A monthly report wants "الشهر الماضي" and a weekly one "الأسبوع الماضي". Adding calendar presets changes `find.md`'s filter, so it is left for that conversation.
5. **Time zone.** A fixed offset (no daylight saving) avoids a crate. A named zone needs `chrono-tz`.
6. **Minutes.** The comp offers whole hours only.
7. **Telling the creator.** Should a failed send (not a partial one) email the report's creator? The tree count and the attention filter cover it in the interface. An email cannot help when SMTP itself failed. The comp does not draw this email.
8. **Keeping sent emails.** "كيف وصل" re-renders a run's dates with today's data. If the data changed since, the numbers can differ from what arrived. Keeping each sent body (capped at 256 KB) would fix that at a disk cost.
9. **The riyal symbol in email.** It is written as "ر.س". Unicode 17's riyal sign (U+20C1) could replace it once common fonts carry it.
10. **`lettre`.** It needs its approval line in section 3.
11. **Rebuilding `query_logs`.** It must be coordinated with `design-querylog`.

Note on the comp: the scrim is written as `backdrop-filter: brightness(.5)`, as in `find-comp.html`. The build uses the scrim token.
