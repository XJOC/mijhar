# Filter values from a query: proposed rules

Status: **proposal**, from the `design-filter-values` track (PROJECT_PLAN, section 10, Metabase parity item 3). The reference page is `docs/design/filter-values-comp.html`. Nothing here is in `DESIGN.md` or `PROJECT_PLAN.md` yet. The design conversation moves the rules into `DESIGN.md`, and the manager moves the data, API, cache, and import needs into the plan.

The list lives inside the dashboard world unchanged: graphite panels, 1px seams, no shadows, one working accent, Alyamama with JetBrains Mono for figures. It reuses the period popover from `find-comp.html`: a panel under its chip, a two-column grid, and a bottom sheet on phones.

Layout: the track dealt three structures from a ranked list of seven: a centred search dialog like ⌘K, a two-pane panel (list and chosen), and an inline combobox chip with tokens. The designer chose the two-pane panel. It repeats the period popover's grid, keeps the chosen values in view while search hides the rest of the list, and folds into the same bottom sheet on phones. The dialog interrupts for a task that needs no protected focus. The combobox breaks the "name, then value" chip and makes the filter bar grow on phones.

## Proposed DESIGN.md sections

### Filter value list
A filter with a list opens a panel of values under its chip. The list comes from one of two sources: a fixed list the admin typed, or the result of a query the admin wrote. A filter without a list stays a typed field.

- **Chip:** the Filter select chip, unchanged: the muted name, then the value, then a muted chevron. The chip is 36px tall and at most 320px wide, and the value is cut with an ellipsis.
  - No value: the "all" phrase of the filter ("كل المدن").
  - One value: its label.
  - Two values: both labels joined by "و" ("الرياض والخبر").
  - Three or more: a count with its Arabic count word ("3 مدن").
  - A value the list does not have shows as it is, and an ID shows in mono.
  - The open chip takes the accent border.
- **Panel:**
  - It sits 6px under its chip, aligned to the chip's inline-start edge, and moves inward when it would cross the filter bar's end.
  - It uses the panel colour with a strong-seam border and a 6px radius, and no shadow.
  - Its height is at most `min(500px, 100vh − 170px)`, and only the list scrolls.
  - It is a non-modal dialog. Esc, "إلغاء", or a click outside closes it without applying, and focus returns to the chip. ArrowDown on the chip opens it.
- **Multiple choice** (560px wide):
  - *Search:* a 38px field on the ground colour, focused when the panel opens.
  - *List:* at inline-start. 36px rows, each with a 16px checkbox drawn in the system's colours: a strong-seam box, and when checked, the accent fill with an on-accent check.
  - *Chosen pane:* 200px at inline-end, behind a seam, on the panel mixed 40% toward the ground. Its heading is "المختارة" with a mono count. Each chosen value is a 32px row with a 26px "إزالة" button. "مسح الاختيار" is a link below the rows. With nothing chosen, the pane says what the cards show ("لم تختر مدينة بعد، فتعرض البطاقات كل المدن.").
  - Ticking a row changes only the panel's draft. The list keeps its order, so rows never jump under the pointer.
  - *Footer:* the list's size and freshness at start, the refresh button, then "إلغاء" and "تطبيق" at end. "تطبيق" is primary and enabled only when the draft differs from the applied values. The footer always keeps the size and freshness. While the draft differs, a line under the chosen pane's heading counts the changes ("تغييران لم يُطبّقا"), on desktop and phone alike.
- **Single choice** (360px): the same search and list without checkboxes.
  - The first row is the "all" phrase.
  - The checked row takes the accent wash and an accent-text check at its inline-end, as the period presets do.
  - A pick applies at once and closes the panel, as a period preset does.
- **Short list** (8 values or fewer): no search field, 260px wide. The checked row takes the keyboard when the panel opens.
- **Search:**
  - The search uses the folding of ⌘K search: tashkeel and tatweel are dropped, the hamza forms of alef become ا, ة becomes ه, and ى becomes ي. A leading "ال" on a query word longer than 3 letters is ignored.
  - Matches rank name start first, then word start, then anywhere, in the query's order inside each rank.
  - Matched letters are ink at 600. Weight marks a match, not colour.
  - No match: "لا مدينة باسم «…»." and a line that says how matching works.
- **Keyboard:**
  - The search field is a combobox over a listbox (`aria-multiselectable` for multiple choice), with `aria-activedescendant`.
  - No row is active until the person types or presses an arrow. Typing makes the first match active.
  - Enter toggles the active row (multiple) or picks it (single).
  - The active row takes the raised panel and the inset 1px accent ring.
- **Long lists:**
  - The list holds at most 1,000 values (see the cache and API needs).
  - The panel draws at most the first 100 rows of the current search. A muted line under them says "تظهر أول 100 من 1,000. اكتب جزءاً من الاسم لتصل إلى البقية.".
  - While a search is typed, the footer counts the matches before the size ("2 من 38 مدينة").
  - When the query returned more than 1,000 values, the footer says "أول 1,000 منتج". A search with no match among them adds "في أول 1,000 قيمة".
  - A **one-column** list cut at 1,000 then offers "استعمال «…» كما كتبته", which applies the typed text as the value, because a one-column list sends what it shows. Enter does the same when nothing matches.
  - A **two-column** list cut at 1,000 never offers it: the typed name is not the ID the cards expect. Its no-match note says the search cannot reach past the cut and asks the viewer to have the dashboard's admin narrow the source. The editor's warning for such a query tells the admin to narrow it.
- **Value and label:**
  - A one-column result shows each value and sends it as it is.
  - A two-column result sends the first column and shows the second (the city ID and its name).
  - The link and the cards carry the sent value, so a shared link survives a renamed city.
  - The chosen values keep the list's order, so the link does not depend on click order.
- **Freshness:** the footer reads the list's size, then when it was fetched ("38 مدينة، حُدّثت قبل 4 دقائق"). A 28px refresh icon button ("تحديث القائمة") fetches the list again past the cache. A fixed list has no time and no refresh. A single-choice fixed list has no footer. A multiple-choice fixed list keeps a footer with "إلغاء" and "تطبيق" only.
- **States** of the list itself. These are separate from the cards' states.
  - *Loading:* six skeleton rows (with skeleton boxes for multiple choice). The search field is disabled and reads "جارٍ تحميل القائمة".
  - *Empty:* "قائمة المدن فارغة الآن." with one line on what the cards show. An admin also gets "فتح إعداد الفلتر". A viewer reads that the cards show all values, and that the dashboard's admin can check the source.
  - *Error:* "تعذّر تحميل قائمة المدن." and "إعادة المحاولة". An admin also gets "فتح إعداد الفلتر". There is no machine code and no SQL. The cards keep running with the applied values.
  - *A value in the link that the list no longer has:*
    - The cards still run with it, so the link shows what its sender saw.
    - The chip adds a warn triangle with an Arabic label.
    - A line under the filter bar names the value in mono and says it is no longer in the list, with "إزالتها من الفلتر".
    - In the chosen pane, the value shows as it is, with "ليست في القائمة الآن" in warn under it.
    - The warn colour is always paired with the triangle or the words (the Syntax State Rule).
    - A list cut at 1,000 does not raise this state: the value may sit past the cut.
- **Applying:** applying a list updates the link and runs again every card that uses the filter. Each card shows its skeleton meanwhile, and the bar's freshness says "جارٍ التحديث". A list filter applies from its own panel. The bar's "تطبيق" stays for typed filters only.
- **Phone (760px and below):**
  - The chips share rows two by two. The period chip takes a whole row, and the value follows the name with no gap.
  - The panel is a bottom sheet 86vh tall over the scrim, with a grab handle, a 16px title row with a 40px close button, and a 44px search field.
  - Rows are 48px.
  - The chosen pane becomes a wrap of outlined tokens above the footer.
  - The pending-change line sits above the tokens.
  - The footer wraps: the freshness line and refresh first, then "إلغاء" and a full-width "تطبيق", 44px tall.

### Filter values source (dashboard editor)
The dashboard editor's filter list becomes a workbench like the card editor:
- **Layout:**
  - A 300px filter list at inline-start (260px at 1240px and below). Each item shows the label, its source in muted words, the SQL name in mono, and a source icon. The current item takes the accent wash and inset ring. "إضافة فلتر" ends the list.
  - The form is in the middle.
  - A 420px preview column is at inline-end (340px at 1240px and below).
  - The header carries the status note, "إلغاء", and "حفظ الفلاتر".
- **The filter group:** "العنوان الظاهر للمشاهد", "الاسم في SQL" (mono, LTR, with the hint "تكتبه البطاقات `{{city}}`"), "نوع القيمة" (نص، رقم، تاريخ), and "الاختيار" (قيمة واحدة، أكثر من قيمة). Both choices are segmented controls.
- **The source group:** a segmented control with "يكتبها المشاهد", "قائمة ثابتة", and "من استعلام", and one line under it on what each source means.
  - *Fixed list:* the textarea, one value per line, as today.
  - *Query:*
    - "المشروع" is a select, with the note that the query runs on that project's database, limits, and timeout.
    - Then comes the SQL block (132px, resizable, syntax colours), under a run bar: the last preview time and value count, then "معاينة القيم" with ⌘↵ or Ctrl ↵.
    - The hint under the block states the column rule. It also says the query cannot use dashboard filters such as `{{region}}`.
    - A failed preview replaces the hint with the cause in coral, and a wavy coral underline marks the token when it is known.
- **Preview column:**
  - For a query, the column first says which column is sent and which is shown.
  - It then has two tabs, as in the card editor: "كما يراها المشاهد" draws the chip and the panel inert, with real rows and footer, and "القيم" shows a table with the columns "يُرسل إلى البطاقات" and "يظهر للمشاهد" (the first 8 rows, then a count of the rest).
  - A result over 1,000 rows adds a warn box: the list keeps the first 1,000 in the query's order, and the admin can narrow the query or switch to a typed field.
  - The preview runs with the project's limits and never uses the cache. The rule matches the card editor's preview.
- **One primary at a time:**
  - "معاينة القيم" is primary when there is no preview yet, when the SQL is newer than the last preview, and after a failed preview.
  - Otherwise "حفظ الفلاتر" is primary whenever there are unsaved changes.
  - While the SQL is stale, the run-bar time turns warn ("معاينة 09:14، قبل آخر تعديل"), and the preview dims to 50%.
  - Save is disabled only while the query is empty. After a failed preview, saving is allowed, and the note says that viewers will see the list's error.
- **Period filter:** shows its fixed values in one line, and has no source.
- **Phone:**
  - The filter list becomes a horizontal row of 44px items.
  - The form and the preview stack in one column.
  - The segmented controls span the width.
  - The header actions move to a sticky bottom bar, as in the card editor.

### The Editor-Only SQL Rule (proposed new wording)
> **The Editor-Only SQL Rule.** SQL and filter syntax such as `{{city}}` appear only inside the two editors an admin opens: the card editor, and the dashboard editor's filter settings (each filter's SQL name and hint, and its values query). Dashboards, filter chips, value lists and their states, card states, other admin screens, and messages never show them, not even to an admin. Machine error codes such as `query_timeout` appear nowhere in the interface, the editors included: each code has its own Arabic sentence, and the code stays in the server log (owner, PROJECT_PLAN 2.12).

The values query is SQL that only an admin writes. It lives in the same kind of workbench as the card's SQL, with the same SQL block, run bar, and error line. The filter settings already show each filter's SQL name and its `{{city}}` hint today (`filters.intro` and `filters.name_hint`), so the new wording names what the screens already do and adds the values query to it. Nothing else widens: the value panel shows only the values and their labels.

## Data, API, cache, and import needs (proposal)

1. **`filters_json`:** keep `DashboardFilter` with `deny_unknown_fields`, and add one optional field:
   ```rust
   #[serde(default, skip_serializing_if = "Option::is_none")]
   pub values_query: Option<ValuesQuery>,

   #[derive(Serialize, Deserialize)]
   #[serde(deny_unknown_fields)]
   pub struct ValuesQuery { pub project_id: i64, pub sql: String }
   ```
   - Each source has one shape: a typed field has an empty `allowed_values` and no `values_query`, a fixed list has `allowed_values`, and a query list has `values_query`.
   - A filter with both `allowed_values` and `values_query` returns `422 invalid_input`.
   - Filters saved before this change have no `values_query` and read as before.
   - `project_id` must be a project the dashboard may use (a project of one of its widgets, or the dashboard's project).
   - On save, the SQL passes the guard (`sqlparser`, read-only, one statement, the project's database only).
   - It may not use the dashboard's filters (no `{{…}}`). A query that uses one returns `422 invalid_input` with its own Arabic message.
2. **`GET /api/v1/dashboards/:id/filters/:name/values`**, for anyone who may open the dashboard, including viewers who cannot browse tables:
   - It returns `{ "values": [{ "value": "6", "label": "الخبر" }], "truncated": false, "fetched_at": "2026-12-08T09:10:00Z" }`. `label` is absent for a one-column result.
   - It reads with `fetch` row by row up to 1,000 rows, and at most 256 KB of values, then closes the connection, as the run limits do (`truncated: true`).
   - A result with 0 or more than 2 columns returns an error code with its Arabic sentence.
   - `NULL` values are dropped. A repeated value keeps its first row. All values are sent as text, and DECIMAL keeps its digits.
   - It uses the project's timeout, pool, and concurrency limit, and it writes a `query_logs` row of its own kind, so the query log can show it.
   - `?refresh=1` skips the cache. The server serves at most one refresh per filter every 10 seconds, and later refreshes in that window get the fresh entry.
   - A fixed list never calls this route: its values come with the dashboard.
3. **Preview:** `POST /api/v1/admin/projects/:id/filter-values-preview` with `{ "sql": "…" }`. It is for admins only, runs with the same limits and rules, never uses the cache, and returns the values, `truncated`, the column names, and the row count.
4. **Cache:**
   - The key is the dashboard, the filter name, and a hash of the SQL, so editing the SQL invalidates the entry.
   - An entry lives 10 minutes. It counts against the same 8 MB budget as card results, and a list larger than 256 KB is not cached.
   - The permission check always comes before the cache read, as it does for cards.
5. **Filter values in runs:**
   - Card runs, exports, and previews keep the existing format: `{ "filters": { "city": ["6", "1"] } }`.
   - The server does not check a value against the list. A stale link and a value past the 1,000 cut still run.
   - A value must still parse as the filter's kind (`number`, `date`).
6. **Migration tool (Metabase):** in Metabase, a dashboard parameter's `values_source_type` decides the source.
   - `"static-list"`: its `values_source_config.values` becomes `allowed_values`. A `[value, label]` pair keeps only the value, and the import report lists the lost labels (see open question 2).
   - `"card"` (values from another question or model): the source question's SQL becomes the values query, selecting `value_field` (and `label_field` when set), in the question's project.
     - A native question is wrapped as a subquery: `SELECT DISTINCT v.<value_field>[, v.<label_field>] FROM (<question SQL>) v ORDER BY 2`.
     - A question built in the query builder waits for the question translator (Metabase parity item 4), and the report lists it.
   - No source (values from the connected field): the tool writes `SELECT DISTINCT <column> FROM <table> WHERE <column> IS NOT NULL ORDER BY 1` from the field's table and column metadata.
   - The report counts each kind.
7. **Translations:** each new error code (wrong column count, filter syntax in the values query, and the refresh limit if it gets its own code) needs its `errors.<code>` line in `ar.json`.

## Open questions

1. **Cascading filters** (cities by the chosen region). They are out of this design. They would need the values query to accept other filters' values, the cache key to include them, and the panel to say which filter it follows.
2. **Labels for fixed lists.** Metabase's `CA,California` lines show a label and send a value. Should the fixed list accept "قيمة | تسمية" lines, or should a list that needs labels move to a query?
3. **The 1,000 cap.** Is 1,000 values (256 KB) right for every instance, or should it be a project setting next to `max_rows`?
4. **Search past the cap.** Today the panel searches only the first 1,000 values. A one-column list offers "استعمال كما كتبته", and a two-column list has no way past the cut. The alternative is a server search (`?q=`) that filters the query's result, which would have to read past the cap on every keystroke.
5. **Who may refresh a list.** The comp gives the refresh button to every viewer, with a 10-second floor per filter. It could be limited to admins.
6. **A default value.** Should a list filter have a default value, as the period does, and should it be required (Metabase's "Always require a value")?
7. **The empty list for viewers.** The comp tells a viewer to ask the dashboard's admin. Should it name the admin, or say nothing?

Note on the comp: the scrim is written as `backdrop-filter: brightness(.5)`, as in `find-comp.html`. The comp's period chip links to `find-comp.html`, where the period popover is drawn. The board's numbers follow the chosen filters only roughly. They are sample data, marked as such.
