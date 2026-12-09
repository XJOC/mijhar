# Export and public links: proposed rules and needs

> Proposal, not a decision. The design session moves the rules below into `DESIGN.md` once the owner accepts `docs/design/share-comp.html`, and the manager moves the data, API and import needs into `PROJECT_PLAN.md`. Nothing here is built yet.

Why: PROJECT_PLAN 2.14 item 7. Today a card exports CSV and nothing else, and a dashboard reaches only people with an account. Managers send numbers to people outside the screen (a PDF in a message, an Excel to a colleague), and some dashboards must be read by a partner with no account.

The owner was not asked about this screen. The proposal rests on these assumptions, each listed again as an open question at the end:
- Only admins create and revoke public links. Anyone who can read a card can export it.
- A public link freezes the filters on screen when it is made, and the visitor cannot change them. A dashboard may have many links, one per audience.
- The public page offers no export. There is no expiry in the first version.
- PDF is made by the browser's print dialog from a print layout of the board. The server draws no charts, so the binary stays single and under 50 MB. Excel is made on the server from the same rows as CSV.
- The layout is "tools where they already live, one list in Admin", chosen by the designer from three dealt structures.

## Proposed DESIGN.md changes

### Card tools: one download button

The CSV icon button becomes a download button: the same 26px icon button, in the same place (after refresh), `aria-label` "تنزيل نتائج البطاقة", `aria-haspopup="menu"`.

- **Menu:** 248px on the raised panel, strong-seam border, 6px radius, 4px padding, under the button with their inline-end edges lined up (above it when the screen ends first). It is headed "تنزيل نتائج البطاقة" in 13px muted, then three 36px rows: CSV, Excel, PDF. Each row has the 16px download glyph, the format name set in the Latin of IBM Plex Sans Arabic, and its extension in mono small muted at inline-end (`.csv`, `.xlsx`, `.pdf`, in an LTR isolate). Arrow keys move through the rows, Enter chooses, Esc closes and returns focus to the button.
- **Phones:** the "⋯" menu gains the three formats as rows after a seam: "تنزيل CSV", "تنزيل Excel", "تنزيل PDF", 44px each. The menu is a bottom sheet (see Panels and sheets).
- **Visibility:** KPI and bar cells keep their tools hidden until hover or focus-within. An open menu or a running export keeps them visible.
- **The card's receipt:** a line right under the card header (13px ink-2, a 14px glyph at inline-start). The card grows by one line; nothing is covered.
  - *Running:* a turning glyph and "جارٍ تجهيز Excel…", with "إلغاء" at inline-end.
  - *Done:* an up-green check and "نُزّل «الإيرادات اليومية.xlsx»". It leaves after 4 seconds.
  - *PDF ready:* "جاهز للطباعة. اختر «حفظ بصيغة PDF» من النافذة." and the link "فتح النافذة".
  - *Cut:* a warn triangle and "تم تصدير أول 5,000 صف فقط. الملف لا يحوي بقية الصفوف.", with "إغلاق". This is today's truncation notice, in warn because the file exists and is incomplete.
  - *Failed:* a coral triangle, the cause, and "إعادة المحاولة". The cause is the card's own error sentence (`errors.<code>`), cut to its first clause.
- **Forbidden cards:** a card the viewer may not read keeps no download button, as it keeps no refresh today.

### Dashboard header

The actions after the title are, in order: "نسخ الرابط مع الفلاتر", **"تصدير"**, "تعديل" (admins), refresh, "…" (admins). **"الروابط العامة"** is an item of "…" (the title-row order in `navigation.md`).

- **"تصدير":** a 32px secondary button with the download glyph and a chevron; it opens the export panel. Every viewer has it.
- **"الروابط العامة":** an item in the "…" menu with a globe glyph and the count of open links, for admins only. It opens the share panel.
- **The tag:** when the dashboard has at least one public link, admins see a 22px outlined tag beside the title with a 12px globe glyph and ink-2 text: "رابط عام واحد", "رابطان عامان", "3 روابط عامة". It is a button that opens the share panel. Viewers never see it.
- **Phones:** "نسخ الرابط مع الفلاتر" is icon-only (its `aria-label` keeps the words) so the row holds four controls; "تعديل" stays hidden as today.

### Panels and sheets

Export and share use one container.

- **Popover (above 760px):** 380px wide (440px for the share panel) on the panel colour, strong-seam border, 6px radius, no shadow, a 120ms fade. It opens 6px under its button with their inline-end edges lined up, and flips above when the screen ends. It is non-modal: Esc, a click outside, or its own "إلغاء" closes it, and focus returns to the button.
- **Head:** the Title (16px 600) and a 13px muted line with the dashboard's name. Body: 12px 16px 16px padding and 14px between blocks.
- **Sheet (760px and below):** the same content as a bottom sheet over the scrim (`backdrop-filter: brightness(.5)`): up to 86vh, 10px top corners, a strong-seam border, a grab handle, a 40px close button at inline-end, a 240ms slide. Buttons are 40px in a row and 44px alone; segmented options are 36px; checkboxes are 20px.

### Export panel (dashboard)

- **Format:** a full-width segmented control "PDF | Excel", with one line under it that says what it makes.
  - PDF: "صفحات A4 عرضية بعنوان اللوحة والفلاتر ووقت التصدير. يجهّزها المتصفح وتحفظها من نافذة الطباعة."
  - Excel: "ملف واحد: ورقة «عن الملف» وورقة لكل بطاقة بصفوفها كما في CSV. يجهّزه الخادم."
  - The last choice is remembered for the session.
- **Scope:** only when the dashboard has tabs: a segmented control "كل التبويبات | التبويب المفتوح", all tabs by default. An untabbed dashboard has no scope control.
- **Summary:** a definition list under a seam, 13px.
  - *البطاقات:* "12 بطاقة استعلام في 3 تبويبات", or "7 بطاقات استعلام في «نظرة عامة»".
  - *الفلاتر:* the applied filters as one line, muted name then value, each pair kept whole.
  - *التجهيز:* PDF "تعمل البطاقات التي لم تُفتح بعد، ثم تُرتَّب الصفحات."; Excel "قد يستغرق نصف دقيقة. يمكنك متابعة القراءة."
- **Actions:** the primary "تصدير PDF" or "تصدير Excel", and "إلغاء".
- **Rules:**
  - The filters are the applied ones (the address's). A typed value still waiting for "تطبيق" is not in the file.
  - PDF carries text and heading cards. Excel does not, because they have no rows.
  - A card the viewer may not read is left out, and the receipt names it.
  - Excel is disabled, with "لا بطاقات استعلام في هذا النطاق" under the button, when the scope has no query card.
  - Exporting every tab runs the cards of tabs that were never opened. They run with the same run endpoint, permissions, limits and cache as any card.

### The receipt strip

A seamed strip under the title row, 14px below it, across the main column: panel, strong-seam border, 6px radius, 10px 14px padding. A glyph at inline-start (16px), the title (14px 500), an optional list or track, the detail (13px muted), and the actions at inline-end as 28px secondary buttons. It is `role="status"`, and `role="alert"` when it fails. It slides in over 200ms. It sticks to the top of the main column while the page scrolls. On phones it is a fixed bar 10px from the bottom on the raised panel, its buttons 40px in a row of their own.

- **Running, PDF:** a turning glyph, "جارٍ تجهيز PDF للوحة", the detail "7 من 12 بطاقة · البطاقات التي لم تُفتح بعد تعمل الآن" with the counts in mono, and a 4px track in `grid` with an ink-2 fill (`role="progressbar"`). The accent is not used: the strip is not data. Action: "إلغاء".
- **Running, Excel:** the same, without the track, because the server cannot say how far it has got: "يجهّزه الخادم، 12 ثانية حتى الآن. قد يستغرق نصف دقيقة."
- **Ready, PDF:** an up-green check, "جاهز للطباعة: 12 بطاقة في 3 تبويبات", the detail names the print dialog's choice ("اختر «حفظ بصيغة PDF» من نافذة الطباعة"), the page count and the filters. Actions: "فتح نافذة الطباعة" and "إغلاق". After the dialog opens the detail says so and the button reads "فتحها من جديد".
- **Ready, Excel:** "نُزّل «مبيعات الشهر.xlsx»", the detail "13 ورقة: «عن الملف» ثم ورقة لكل بطاقة. بالفلاتر: …", "إغلاق".
- **Partial:** a warn triangle. The title says what is missing in words, with the word in warn 600 ("جاهز للطباعة، لكن بطاقتين لم تُجهَّزا"; "نُزّل الملف، لكنه ناقص"). Under it a list, one row per loss: the card's name and the cause ("انتهت مهلة الاستعلام", "قُطعت عند 5,000 صف", "لا تملك صلاحية مشروعها"). The detail says where else it is recorded. Actions: "إعادة التجهيز", the print button for PDF, and "إغلاق".
- **Failed:** a coral triangle, "تعذّر تجهيز Excel" with "تعذّر" in coral 600, the cause in one Arabic sentence, "إعادة المحاولة" and "إغلاق". No machine code.
- **Never a clean success for a file that lost something.** The strip stays until it is closed, a new export replaces it, and leaving the page drops it.

### The PDF page

The reference is the PDF view of the comp. A4 landscape. The page is the light palette always, because it is printed.

- **Header:** the dashboard title (Headline 22px 600); under it the tab's name (Title 16px 600 ink-2) when the dashboard has tabs; then the applied filters ("الفلاتر المطبّقة:", then each name in muted and its value) in 13px. At inline-end: "صُدِّر الأحد 6 ديسمبر 2026، 09:34" (the time in mono) and "بواسطة بدر العمري" in 13px muted. A strong-seam rule closes the header.
- **Board:** the board's own grid and seams: 4 columns, 174px rows, the same card sizes. Every card draws as on screen without its tools, and its freshness line gives its own run time ("حُدّث 09:31").
- **Footer:** a seam rule; "بواسطة مجهر" at inline-start, "البيانات المعروضة تجريبية" in the middle when the data is sample, the page ("1 من 4", mono) at inline-end.
- **Page breaks:** a card is never cut between pages; a card that does not fit moves whole to the next page. Each tab starts a new page with its name. A heading card stays with the card after it.
- **A table** in a dashboard prints the rows that fit its card, with a muted line under them: "تظهر أول 4 من 340 صفاً. الملف الكامل في Excel." A table in a card's own PDF continues across pages with its header row repeated, up to the export row limit.
- **A card that failed** shows its cause sentence in its cell and nothing else.
- **A card's PDF:** the same page with the card's title as the header and the card across the full width.
- **Print layout:** `@page { size: A4 landscape; margin: 10mm }`; the light tokens forced; the top bar, tree, filter bar, tab strip, card tools and strip hidden; `break-inside: avoid` on cells; every tab's board mounted, each starting with `break-before: page`. Chart.js canvases are re-measured around print.

### The Excel workbook

The reference is the Excel view of the comp.

- **First sheet "عن الملف":** the dashboard title, the export time, who exported, the applied filters, then a table: sheet, tab, rows, note. A truncated card's note reads "مقطوعة عند 5,000 صف"; a failed card has no sheet and a row naming its cause. A last line says how many text and heading cards were not exported.
- **One sheet per query card**, named after its title, at most 31 characters, with `[ ] : * ? / \` replaced by a dash; a repeated name takes " (2)".
- **Values as in CSV:** raw, no thousands separators, no riyal symbol. Numbers are numeric cells (a DECIMAL with more than 15 significant digits is a text cell, so no digit is lost), dates and date-times are date cells with a `yyyy-mm-dd hh:mm:ss` format, NULL is an empty cell. A text cell is a string cell, so a leading `=` never runs as a formula and needs no escape.
- **Layout:** row 1 holds the column names, bold and frozen. Sheets are right to left. Column widths follow the header and the first rows, up to 40 characters.
- **Size:** the same `max_rows` and `max_bytes` as CSV. A truncated sheet is named in "عن الملف" and in the receipt.
- **File name:** the dashboard's title with the characters file systems refuse replaced, as `csvFileName` does, and `.xlsx`.

### Public link: the share panel

For admins only. The panel has one body per state, and a dashboard with no query card cannot be shared: the primary stays disabled with "اللوحة بلا بطاقات استعلام".

- **Create (also the empty state):**
  - *The warning:* an amber block with a triangle and the words, never colour alone. Its title is "يفتح هذا الرابط اللوحة لأي شخص يملكه". Its text says there is no sign-in and no permission check, and names what opens: how many cards, how many tabs, and **which data sources**: "من مصدري بيانات: المتجر الإلكتروني والمستودع، حتى لو لم تكن لمن يفتحه صلاحية عليهما." A dashboard can hold cards of several projects, so the sentence names every one. It also says how many of the cards are tables, because a table shows real rows (customer names, amounts), not only totals: "منها 3 جداول تعرض صفوفاً حقيقية".
  - *Live and open-ended:* a second line, "البيانات حيّة: كل من يفتح الرابط يرى آخر بيانات. والرابط لا ينتهي حتى تلغيه.", because the link is not a snapshot and has no expiry.
  - *What the visitor sees:* three lines with 14px glyphs. The board is read-only, with its tabs and data as it is now. The filters are frozen on what is on screen, shown as 28px chips and not changeable by the visitor. There is no tree, no edit tools and no export, and no project or folder names.
  - *The confirmation:* a checkbox "أفهم أن أي شخص يملك الرابط سيرى هذه البيانات". The primary "إنشاء الرابط العام" is disabled until it is ticked, and the line "علّم المربع أولاً لتنشئ الرابط." says why. The box starts unticked every time.
  - *Failure:* a coral block above the warning, "تعذّر إنشاء الرابط. لم يُنشأ شيء، فلا رابط يعمل الآن."
- **Ready:** a check and "تم إنشاء الرابط العام"; a read-only LTR mono field with the primary "نسخ الرابط" (it becomes a check and "نُسخ" for 3 seconds, and a status line says so); a line that says the link stays open until revoked and where it is managed ("أي شخص يملك هذا الرابط يفتح اللوحة الآن، وتبقى مفتوحة له حتى تلغيه. تراه في «الإعدادات › الروابط العامة»، وتلغيه من هناك أو من هنا."); the frozen filters; "تم".
- **List (when the dashboard has links):** the panel is headed "الروابط العامة لهذه اللوحة". Each row has the link shortened in mono LTR (`…/p/Hk3x9T…6iN0`) with copy and open-in-new-tab icon buttons, its frozen filters as chips, "أنشأه بدر العمري، 2 ديسمبر · فُتح قبل ساعتين" in 13px muted, and a ghost coral "إلغاء الرابط". Below the rows: "رابط جديد بالفلاتر الحالية" and the link "كل الروابط العامة في الإعدادات".
- **Revoking:** the row opens a confirmation inside itself (bordered, on the ground): "إلغاء هذا الرابط؟ يتوقف فوراً. من يفتحه بعد الآن يرى صفحة تقول إنه لم يعد يعمل، والروابط الأخرى لا تتأثر." with the danger "إلغاء الرابط" and "تراجع". A failure adds "تعذّر إلغاء الرابط. ما زال يعمل. حاول مرة أخرى." in coral. On success the row collapses over 160ms and a status line says "أُلغي الرابط. من يفتحه الآن يرى صفحة تقول إنه لم يعد يعمل."
- **States of the list itself:** loading (four skeleton lines), error ("تعذّر تحميل الروابط" with "إعادة المحاولة"; nothing changed and existing links still work), empty (the create body).
- **Focus:** the first harmless control, never the revoke button.
- **Touch:** under 760px the copy and open icon buttons and "إلغاء الرابط" in the panel are 40px, and the card receipt's close and retry links carry a 40px hit area.

### Public links list (Admin)

- **Navigation:** the settings menu gains **الروابط العامة**, first in the group المشاركة والمتابعة, at `/settings/public-links`, with a globe glyph and the number of open links in mono at inline-end (`navigation.md`).
- **Header:** the headline "الروابط العامة", the sample-data tag, and "روابط تفتح لوحة لأي شخص يملكها بلا تسجيل دخول. ألغِ ما لم تعد تحتاجه." At inline-end: the freshness line (time in mono) and a refresh icon button.
- **Toolbar:** a segmented control "كل الروابط 5 | لم تُفتح منذ 30 يوماً 2" with mono counts, and a muted count line ("5 روابط عامة على 4 لوحات"). A stale link is one whose last open, or its creation when it was never opened, is 30 days ago or more.
- **Table:** a seamed sheet on the panel with the data table's header and row rules. Columns:
  - *اللوحة:* the title (600) and the path "المشروع › المجلد" in 13px muted.
  - *الفلاتر المثبّتة:* the frozen filters as one line, each pair kept whole.
  - *أنشأه:* the creator's name.
  - *أُنشئ:* the date, the time in mono, and the age in muted under it.
  - *آخر فتح:* the relative time, or "لم يُفتح بعد" (never opened and under 30 days old) or "لم يُفتح قط" (never opened and older). A stale link adds an amber dot and "لم يُفتح منذ أكثر من 30 يوماً".
  - *Actions:* copy and open icon buttons, and the ghost coral "إلغاء الرابط".
- **Revoking:** the row takes the raised panel and a full-width confirmation row opens under it (the same text and buttons as in the share panel; a failure adds the coral line inside it). Esc closes the confirmation and returns focus to the row's "إلغاء الرابط". The row collapses over 160ms on success.
- **States:** loading (four skeleton rows), empty ("لا روابط عامة مفتوحة" with a check: "كل لوحاتك لا تفتح إلا بتسجيل الدخول." and where links are made), empty under the stale filter ("لا روابط راكدة" with "عرض كل الروابط"), error ("تعذّر تحميل الروابط العامة" with "إعادة المحاولة").
- **Phones:** each row is a stacked block: title, path, filters, "من · متى · آخر فتح", the stale line, then 40px actions.
- **URL:** `filter=stale`.

### The public page

The page at `/p/<token>`.

- **Shell:** no tree. A bare 48px top bar (52px on phones) with the brand at inline-start (the white-label brand) and the 22px tag "عرض عام للقراءة فقط" with an eye glyph at inline-end. No project switcher, search or avatar.
- **Header:** the dashboard's title and description, the sample-data tag when it applies. No breadcrumb, because project and folder names stay private, and no "نسخ الرابط": the address is the link.
- **Frozen filters:** one line under the title: "الفلاتر مثبّتة من صاحب الرابط:" then 28px chips with a 12px lock glyph (a name in muted, its value in ink), with the freshness line at inline-end. They have no chevron and no hover, so they do not read as controls.
- **Tabs and board:** the tab strip works as on the dashboard (`?tab=<id>`). The board is the same, without card tools: no edit, refresh or download.
- **Card states:** the four states as usual. The error reads "تعذّر تحميل هذه البطاقة. جرّب مرة أخرى بعد قليل." with "إعادة المحاولة", with no "فتح في المحرر" and no cause that names a table.
- **Page states:** loading (skeleton for the title, three chips, three tabs and the board's cells) and error ("تعذّر فتح اللوحة" with "إعادة المحاولة").
- **Theme:** it follows the visitor's system theme; dark is the default.
- **Foot:** "البيانات المعروضة تجريبية" at inline-start when it applies, the credit "بواسطة مجهر" at inline-end.

### The page behind a dead link

One page for a revoked link, a link that never existed and a deleted dashboard, so it reveals nothing. A 440px panel centred in the bare shell: a crossed-link glyph, "هذا الرابط لم يعد يعمل", "أُلغي الرابط، أو حُذفت اللوحة. اطلب رابطاً جديداً من الشخص الذي أرسله لك.", and a quiet "لديك حساب؟ سجّل الدخول". It has no retry, because nothing can change by retrying. The response is a 404.

### Changes to existing sections

- **Cards / Containers, Header:** "for an admin 'تعديل البطاقة', then refresh and CSV" becomes "…then refresh and the download menu", and the phone menu lists the three formats.
- **Colors:** Pending Amber also marks the exposure warning and a partial export; Coral Fall also marks a failed export and the revoke action. Both are always paired with a glyph or a word.
- **Layout:** the receipt strip sits under the title row. The settings menu gains "الروابط العامة".
- **Tabs (`docs/design/tabs.md`):** an export covers all tabs or the open one; a public link opens the first tab and honours `?tab=<id>` but never filter values from the address.
- **Not built in v1:** the comp shows no ⌘K trigger or "جديد" button, in line with that section.

## Data, API and import needs

For the manager to place in `PROJECT_PLAN.md`. These are suggestions; the plan decides the names.

### SQLite

New table `public_links`, in a new migration file:
- `id INTEGER PRIMARY KEY`
- `dashboard_id INTEGER NOT NULL REFERENCES dashboards(id) ON DELETE CASCADE`, indexed
- `token TEXT NOT NULL UNIQUE CHECK (length(token) = 43)`: 32 random bytes in base64url. It is stored as is so an admin can copy a link again (see the open question on hashing).
- `filters_json TEXT NOT NULL`: the frozen filter values, read and written through a `struct` with `serde` and `deny_unknown_fields`, keyed by the dashboard's filter names.
- `created_by INTEGER NULL REFERENCES users(id) ON DELETE SET NULL` and `created_by_name TEXT NOT NULL`, a copy so the list survives a deleted user.
- `created_at TEXT NOT NULL` and `last_opened_at TEXT NULL`, written at most once every 10 minutes per link, so an anonymous page view is not a database write.
- Revoking deletes the row. No history is kept.
- Limits: 20 links per dashboard and 200 per instance, refused with `409 public_link_limit`.

`query_logs.source` gains `public`, as the schedule proposal gains `schedule`, so the log screen can show the runs a link caused. The two changes to that table should be one migration.

### API

Admin routes (session, `Origin` check, admin only):
- `POST /admin/dashboards/:id/public-links` `{ filters }` creates a link and returns `{ id, token }`. It refuses a dashboard with no query card (`422 invalid_input`).
- `GET /admin/dashboards/:id/public-links` lists one dashboard's links; `GET /admin/public-links` lists all, each with the dashboard's title and path, the creator's name, `created_at`, `last_opened_at` and the frozen filters.
- `DELETE /admin/public-links/:id` revokes. Revoking an unknown link is `404 not_found`.

Public routes (no session; the server must never read the cookie on them, so there is no ambient identity):
- `GET /api/public/:token` returns the dashboard's view without `project_id`, `sql_query` or any project or folder name: title, description, tabs, widgets, and the frozen filters as a display list (name, label, shown value).
- `POST /api/public/:token/widgets/:id/run` takes no filter values (any sent are ignored) and runs the widget with the link's frozen filters through the same template, guard and limits as any run. A widget that is not on the link's dashboard is `404 public_link_not_found`. Public runs share the concurrency limit and the 60-second cache, so a fixed filter set is mostly served from the cache.
- A per-IP limit on public routes (for example 30 runs a minute), refused with `429 rate_limited`.
- Every public response carries `Referrer-Policy: no-referrer` and `X-Robots-Tag: noindex, nofollow`. The SPA route `/p/:token` also carries a `noindex` meta tag.
- An unknown or revoked token gets the same `404 public_link_not_found`, so the dead-link page reveals nothing.
- The values route for list filters is not offered: the filters are frozen.

Export routes (session, `Origin` check, the same permission as CSV):
- `POST /widgets/:id/export.xlsx` with the filters in the body, with `X-Row-Count` and `X-Truncated` as CSV.
- `POST /dashboards/:id/export.xlsx` with `{ filters, tab_id }` (`tab_id` null for every tab) returns a workbook. The cards run one at a time, each under its project's timeout. A failed or forbidden card is skipped and reported, and the file still ships. The report travels in one `X-Export-Report` header: URL-encoded JSON of `{ sheets, failed: [{ id, title, cause }], truncated: [{ id, title, rows }] }`, titles cut at 60 characters, 4 KB at most. If every card fails, the answer is `422 export_all_failed`.
- One workbook at a time (a semaphore with one slot): a second request is `429 export_busy`. The whole export has a 120-second ceiling: `504 export_timeout`.
- **Memory:** each row is read with `fetch` and written straight to the sheet. With the library's constant-memory mode, finished rows go to a temporary file on disk (through `tempfile`), the response streams from it, and the file is deleted when the response ends. Task rule: `just mem` with an export in the mix, before the track closes.
- **Library:** `rust_xlsxwriter` with the fewest features that give `constant_memory` needs a line in section 3 of the plan. The alternative is a store-only ZIP and sheet XML written by hand in about 250 lines, with no new library.
- **PDF needs no server work and no library.** The frontend needs a print stylesheet (see the PDF page), a print-only container that mounts every tab's board when a PDF export starts, the existing run endpoint to fill the unopened tabs, and `window.print()` once every card has settled. Cancelling aborts the pending runs.

### Error codes (each needs an `errors.<code>` line in `ar.json`)

| Code | Status | Sentence |
| --- | --- | --- |
| `public_link_not_found` | 404 | "هذا الرابط لم يعد يعمل." |
| `public_link_limit` | 409 | "بلغت الحد الأقصى من الروابط العامة لهذه اللوحة. ألغِ رابطاً لا تحتاجه." |
| `rate_limited` | 429 | "كثرت الطلبات. انتظر قليلاً ثم أعد المحاولة." |
| `export_busy` | 429 | "الخادم يجهّز ملفاً آخر الآن. أعد المحاولة بعد لحظات." |
| `export_timeout` | 504 | "انتهت مهلة تجهيز الملف. جرّب التبويب المفتوح وحده، أو فلاتر أضيق." |
| `export_all_failed` | 422 | "تعذّر تجهيز كل بطاقات الملف. تحقق من اتصال قاعدة البيانات ثم أعد المحاولة." |

### Metabase import (`tools/metabase-import`)

- Read each dashboard's `public_uuid` and `enable_embedding`. **Create no public link.** A Metabase link points at the old server, and exposing data automatically is the wrong default. The report lists the dashboards that had one, by title ("كانت لها رابط عام في Metabase: 3 لوحات"), so an admin recreates them on purpose.
- Embedding settings are listed as not imported.
- Metabase's download permissions are not carried: any Mijhar viewer may export what they can read. The report says so once.

### Libraries

Excel needs one library line in section 3 (above) or about 250 lines of code. PDF needs none. The frontend needs nothing.

## Open questions

1. **Is a PDF made by the print dialog acceptable?** Assumed yes. The cost is one more step for the user ("حفظ بصيغة PDF" in the dialog), the share sheet on iOS, and no PDF that a server job can attach (scheduled reports already carry no chart images). A server PDF needs a layout, Arabic shaping and a raster path, which means a headless browser (hundreds of MB, outside the 50 MB budget) or three or four libraries outside section 3.
2. **Frozen or working filters on a public link?** Assumed frozen. It keeps the link a reproduction of one view, bounds the queries an anonymous visitor can cause to the saved set (so the cache serves nearly all of them), and keeps value lists off the public surface. Metabase lets visitors change filters; Grafana's shared dashboards support no variables.
3. **Many links per dashboard?** Assumed yes, up to 20, one per audience, because the frozen filters differ by audience.
4. **Expiry and pause?** None. Revoking is the only end. Grafana offers pause and resume; adding either changes the table and both screens.
5. **Should the public page export?** Assumed no: data leaves only as the screen shows it, and no public query costs more than one card run.
6. **Token stored in clear or hashed?** Stored in clear so an admin can copy a link again. Hashing makes a database copy useless to a thief but means a link can be shown only once, at creation.
7. **Excel raw or formatted?** Assumed raw, like CSV (DESIGN.md: "CSV exports stay raw"). Analysts open it to compute. Formatted figures with separators and the riyal symbol would suit managers who only read it.
8. **A progress count for Excel?** The Excel strip shows elapsed seconds because the server answers once. "7 من 12 بطاقة" would need a progress route and a job id.
9. **Page numbers in print.** The comp draws "1 من 4" in the footer. In CSS it needs `@page` margin boxes, which only Chromium supports so far. The build may keep the credit and drop the numbers.
10. **Who exports?** Assumed anyone who can read the card, with the same permission check as CSV.
11. **Public theme.** Assumed the visitor's system theme. A link could carry a theme parameter later.
12. **Merge with the parallel designs.** `design-alerts` will add an alert action to the card, and `design-drill` changes what a click on a chart does. The card's tool order after this proposal is: edit (admins), refresh, download. Settled by the design session: edit (admins), refresh, download, then the alert bell (admins, `alerts.md`). A click on a chart mark opens the `drill.md` menu and adds no card tool.
