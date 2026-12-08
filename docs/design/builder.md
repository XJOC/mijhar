# Question builder: proposed rules

Status: **proposal**, from the `design-builder` track. The reference page is `docs/design/builder-comp.html`. Nothing here is in `DESIGN.md` or `PROJECT_PLAN.md` yet: the design conversation moves the rules into `DESIGN.md`, and the manager moves the definition shape and the API needs into the plan.

The builder lives inside the card editor, which the owner approved in `docs/design/editor-comp.html`. It keeps the editor's workbench: the settings column at inline-start, and the SQL with the card at its board size in the main area. The builder adds a mode, not a screen.

`PRODUCT.md` still says "SQL is the only way to build: no no-code query builder, by design." PROJECT_PLAN 2.15 lifted that ban. The product file needs the same change; this track may not edit it.

## Proposed DESIGN.md sections

### Question builder
A person who does not know SQL builds a card's question from four steps, and the browser writes the SQL. A developer reads that SQL at all times and can take it over as text.

- **Where:** a mode of the card editor, not a new screen. A card is either a builder card or a SQL card.
  - A builder card's settings column opens with a segmented control spanning the column: "السؤال" and "العرض". "السؤال" holds the four steps. "العرض" holds the editor's existing groups (type, columns, size, preview filter values) unchanged.
  - A SQL card has no switch: its column is today's settings column.
- **A new card starts in the builder.** Its first step offers "اختر جدولاً", and the SQL footnote offers "اكتب SQL بنفسك" for developers. Moving from an empty builder to SQL loses nothing, so it asks nothing.
- **Steps:** four groups in fixed order, separated by seams, each with a 13px ink-2 heading. All four always show, so a newcomer sees the whole shape of a question; an unused step shows only its add button. Before a table is chosen, the other three dim to 55% and say "بعد اختيار الجدول".
  1. **البيانات:** the table as a full-width 36px pill (table icon, name, approximate rows in mono at inline-end); one row per join; "ربط جدول" with the count of suggested joins, on its own line; the computed columns with their add button on the next line; and, when the question has no summary, "الأعمدة" (all or a count).
  2. **الشروط:** one pill per condition, then "إضافة شرط" (or "شرط آخر"). With two or more, a hint says "تتحقق الشروط كلها معاً". Conditions are always joined with AND; OR across columns stays in SQL.
  3. **التلخيص:** two labelled rows, "احسب" (measures) and "مقسّماً حسب" (breakdowns). With neither, a hint says the card shows rows as they are.
  4. **الترتيب والحد:** sort pills, "ترتيب", and the limit pill ("الحد بلا حد" or "الحد 100 صف"). With no limit, a hint says the server cuts at the project's limit.
- **Pills:** each choice is a button, 32px tall (40px on phones), on the ground colour with a 1px seam border and a 4px radius.
  - Raw table and column names are JetBrains Mono, LTR and isolated. The joining words between them ("هو", "في", "من فلتر اللوحة", "مجموع") are Arabic in muted text.
  - A column from a joined table carries its table ("customers.city"); a base-table column does not.
  - Hover and the linked state fill with the raised panel and a strong seam. The pill whose editor is open takes the inset accent ring.
  - A pill is removed from inside its editor ("إزالة"), never by a small "×" on the pill.
- **Names:** table and column names show exactly as they are in the database (`created_at`), never prettified or translated. Measures and breakdowns get a default result name in English snake case (`sum_total`, `month`), which the person may rename, in Arabic too.
- **Type marks:** every column in a picker carries a 14px drawn icon and an Arabic type word: نص، رقم، تاريخ، نعم أو لا، JSON. `TINYINT(1)` reads as نعم أو لا; `JSON` takes only empty and not empty.
- **Pickers and editors:** a panel popover with a strong-seam border and a 6px radius, 340px wide.
  - On desktop it opens beside the settings column, level with its pill, so the steps stay readable while it is open. It rises 4px over 180ms.
  - On phones it is a bottom sheet with a 10px top radius, 44px rows, and the scrim.
  - Esc and a click outside close it and return focus to the pill. Enter in a field confirms.
  - Its footer has "إزالة" (the danger button) at start and "تم" (primary) at end. A popover is its own region, so its "تم" does not compete with the header's save.
- **Column picker:**
  - A search field over groups: the base table, each joined table ("مربوط"), computed columns, then "من جداول مرتبطة".
  - The related group lists each table that a foreign key reaches but that is not joined yet, headed by its key ("coupons عبر coupon_id"), with its columns indented. Picking one of those columns adds the join and the condition or breakdown in one step. This is how a person who does not know what a join is still reaches the customer's city from an order.
  - A measure other than a count lists only numeric and date columns. A breakdown hides JSON columns.
- **Joins:**
  - "ربط جدول" lists the foreign-key suggestions, each with its table name and one sentence:
    - many to one: "كل صف من orders مع صفه في customers، عبر customer_id"
    - one to many: "صفوف order_items لكل صف من orders، عبر order_id. قد تتكرر صفوف orders"
  - Suggestions come from the base table and every joined table, in both directions, each table once.
  - Under them, "ربط يدوي": a table, a column of the base table, and the matching column of the other table.
  - Two kinds only, each named by what it keeps: "يُبقي كل صفوف orders" (LEFT JOIN, the default) and "ما له مطابق فقط" (INNER JOIN), each with one line on what happens to unmatched rows. MySQL has no FULL JOIN, and RIGHT is LEFT from the other side.
  - A joined table shows as a full-width row: its name and kind, then the sentence in 13px ink-2 text, the size of every explanation in the builder. Removing a join removes the conditions, measures, and breakdowns that used its columns.
- **Conditions by column type:**
  - *Text:* هو، ليس (several values, entered as chips with Enter)، يحتوي، يبدأ بـ، فارغ، غير فارغ. Values compare as stored; the field says so.
  - *Number:* يساوي، لا يساوي، أكبر من، أصغر من، بين، فارغ.
  - *Date:* فترة (presets: اليوم، أمس، آخر 7 أيام، آخر 30 يوماً، آخر 90 يوماً، هذا الشهر، الشهر الماضي، آخر 12 شهراً، هذه السنة)، بين تاريخين، قبل، بعد، فارغ. A preset moves with the days and counts from the database's date. "آخر N أيام" is today and the N − 1 days before it, as in `find.md`; "آخر 12 شهراً" is this month and the 11 before it.
  - *Yes or no:* نعم، لا.
  - *Value source:* a segmented "قيمة ثابتة / من فلتر اللوحة" heads the editor of a text or date condition when the dashboard has a filter of that kind.
    - A text condition picks one filter by its Arabic label.
    - A date condition uses the "من" and "إلى" pair.
    - The pill shows a funnel icon and "من فلتر المدينة", short enough to stay one line in the 320px column.
    - The editor says that the condition is skipped when the viewer picks no value. The `{{name}}` syntax shows only in the generated SQL.
- **Summary:**
  - Measures: عدد الصفوف، مجموع، متوسط، أصغر قيمة، أكبر قيمة. A measure's editor holds the function, the column, and "الاسم في النتيجة".
  - Breakdowns by a column, or by a date at يوم، أسبوع، شهر، سنة (a segmented control, month by default). The week starts on Sunday.
  - The first date breakdown also adds a sort on it, ascending, as a visible pill.
  - One summary stage only: no question on a question.
- **Computed column:** a name and a one-row SQL expression (`orders.total - orders.discount`), written by someone who knows SQL.
  - Everyone else sees a pill with its name and "عمود محسوب", and uses it in conditions and measures like any column, listed under "أعمدة محسوبة" in the picker.
  - The editor refuses `;` and `SELECT`; everything else is left to the guard when the query runs.
- **Generated SQL:** the main area keeps the SQL block, read-only, titled "SQL المولَّد" with "يكتبه المنشئ، للقراءة".
  - Its bar holds the run meta, "تحرير SQL", and "تشغيل".
  - Its footnote reads "مرّر المؤشر على أي اختيار في السؤال ليظهر سطره هنا".
  - The block fits its lines up to the editor's 236px (resizable) on desktop, so a two-line query gives its space to the card, and folds behind "عرض SQL" with its line count on phones, as today.
- **The pill-to-SQL link (signature):**
  - Hovering or focusing a pill washes the SQL lines it wrote with the accent wash, and hovering a SQL line lights its pill.
  - When a choice changes, its new lines wash once over 1.4s.
  - Reduced motion keeps the wash on hover and drops the fade.
- **Preview:**
  - The builder reruns the preview by itself after each confirmed change ("تم", a picked column, a picked table). It waits for the editor to close, never runs on a keystroke, and a newer change cancels an older run.
  - The meta reads "تحدّثت وحدها 09:14، 12 صفاً". "تشغيل" stays as a secondary button to refresh.
  - A SQL card keeps the manual run and the editor's one-primary rule.
- **Suggested type:**
  - The rule follows the summary's shape:
    - a date breakdown suggests خطي
    - a text or number breakdown suggests أعمدة
    - one measure and no breakdown suggests مؤشر
    - two breakdowns, or no summary, suggest جدول
  - Until the person picks a type, the suggestion is applied, and "العرض" says why ("اختير خطي لأن التلخيص مقسّم بتاريخ").
  - After they pick, the line reads "المقترح: أعمدة" with "استعمله", and nothing changes on its own.
  - The x axis follows the first breakdown, the values the first measure, and amounts the money measures (sums, averages, minimums, and maximums of `DECIMAL` columns and of computed columns).
- **Moving to SQL:**
  - "تحرير SQL", or typing in the read-only block, opens an inline warning band above the SQL. It uses the warn colour at 55% for its border and 7% for its fill, with a warning glyph: "تحرير النص يفصل البطاقة عن المنشئ. بعد الحفظ تبقى استعلام SQL فقط، ولا تُفتح في المنشئ مرة أخرى."
  - The band's buttons are "البقاء في المنشئ" and "فصل وتحرير SQL". It is not a modal.
  - After detaching:
    - the column loses the switch and shows the display groups
    - the SQL becomes editable, with the manual run
    - the note reads "مفصولة عن المنشئ، لم تُحفظ بعد"
    - the footnote offers "رجوع إلى المنشئ"
  - Until the card is saved, "رجوع إلى المنشئ" throws away the hand edits and restores the question.
  - Once saved, the card is a plain SQL card and carries no mark of where it came from.
- **From the table explorer:**
  - The table header gains "سؤال من هذا الجدول" (secondary, before "تصدير CSV"), for people who may edit cards.
  - It opens the card editor with a new card in the builder, the table chosen, and no summary, so the preview shows the table's rows.
  - The breadcrumb reads "مستعرض الجداول / orders".
  - A required "اللوحة" select sits beside the title, warn-bordered until chosen. Save stays disabled with the note "اختر اللوحة التي تُحفظ فيها البطاقة", and the size line says to choose a dashboard to see the neighbours.
- **States:**
  - *Loading the schema:* each step shows skeleton bars, the pickers stay closed, and the meta reads "جارٍ قراءة الجداول". The stored SQL is already shown.
  - *Running:* the editor's card skeleton.
  - *Database error:* the cause in one Arabic sentence under the SQL, with the next step ("انتهت مهلة قاعدة البيانات بعد 30 ثانية قبل أن تُرجع النتيجة. ضيّق الفترة في الشروط، أو أزل ربط جدول لا تحتاجه، ثم أعد التشغيل."). "تشغيل" becomes primary, and the card offers "إعادة المحاولة". No machine code (the Editor-Only SQL Rule).
  - *No rows:* "لا صفوف تطابق الشروط. جرّب فترة أطول، أو أزل شرطاً من السؤال."
  - *No foreign keys:* "ربط جدول" shows no count. The data step says the table has no foreign keys and nothing points to it, and offers the manual join.
  - *Definition out of step with the schema:*
    - A pill whose column is gone turns coral: its name is struck through and it reads "حُذف".
    - The step explains it in coral ("العمود channel لم يعد في orders، فلا يعمل السؤال. أزل الشرط أو اختر له عموداً آخر.").
    - The line in the SQL takes the wavy coral underline, the card says the question cannot run, and "تشغيل" and save are disabled until it is fixed.
- **Phone:**
  - Building works on the phone, because the builder is the path for people without SQL, and they use phones as much as desktops.
  - The order is the editor's: the preview, then the switch and the steps, then the folded SQL.
  - Pickers and editors are bottom sheets, and pills and rows grow to 40 and 44px. Cancel and save stay in the sticky bottom bar.
- **Who:** whoever may edit cards; today that is the admin (see the open questions).

### Card editor (update)
- The SQL block in a builder card is read-only and carries the builder's title, as above.
- The column switch "السؤال / العرض" sits above the existing groups, for builder cards only.
- The "one primary at a time" rule gains a builder clause: a builder card has no stale SQL, so "حفظ البطاقة" is primary whenever there are unsaved changes and the last run did not fail.

## Proposed builder definition (JSON)

Saved beside the generated SQL in a new nullable column. Read and written through a Rust `struct` with `serde` and `deny_unknown_fields`, like `filters_json` and `visual_config_json`.

```json
{
  "version": 1,
  "table": "orders",
  "joins": [
    { "table": "customers", "kind": "left", "from": "orders", "column": "customer_id", "ref_column": "id" }
  ],
  "computed": [
    { "name": "net", "expr": "orders.total - orders.discount" }
  ],
  "conditions": [
    { "column": { "table": "orders", "name": "status" }, "op": "is", "values": ["completed"] },
    { "column": { "table": "orders", "name": "created_at" }, "op": "relative", "preset": "last_12_months" },
    { "column": { "table": "customers", "name": "city" }, "op": "filter", "filter": "city" }
  ],
  "measures": [
    { "fn": "sum", "column": { "computed": "net" }, "as": "revenue" },
    { "fn": "count", "as": "orders_count" }
  ],
  "breakdowns": [
    { "column": { "table": "orders", "name": "created_at" }, "bucket": "month", "as": "month" }
  ],
  "columns": null,
  "sort": [ { "by": "month", "dir": "asc" } ],
  "limit": null
}
```

Field rules:
- `version`: 1. The generator reads the version, so a later change to the SQL it writes does not silently change saved cards.
- `table`, `joins[].table`: names from the project's schema. A table appears at most once, so a column is `{ "table", "name" }` and needs no alias. Joining one table twice (a buyer and a seller from `users`) is out of the first version.
- `joins[].kind`: `left` or `inner`. `from` is the base table or an earlier join. `column` belongs to `from` and `ref_column` to `table`.
- A column reference is either `{ "table", "name" }` or `{ "computed": "<name>" }`.
- `conditions[].op` by column type:
  - text: `is`, `is_not`, `contains`, `starts_with`, `empty`, `not_empty`
  - number: `eq`, `ne`, `gt`, `lt`, `between`, `empty`
  - date: `relative`, `between`, `before`, `after`, `empty`
  - yes or no: `yes`, `no`
  - any of these types: `filter`
- `values` holds strings, numbers, or `YYYY-MM-DD` dates, as the op needs. `preset` is one of `today`, `yesterday`, `last_7_days`, `last_30_days`, `last_90_days`, `this_month`, `last_month`, `last_12_months`, `this_year`. `filter` names a filter of the card's dashboard; a date column uses the `start` and `end` pair.
- `measures[].fn`: `count`, `sum`, `avg`, `min`, `max`. `column` is absent for `count`.
- `breakdowns[].bucket`: `day`, `week`, `month`, `year`, only on a date column.
- `as`: the result name, unique in the question, 1 to 64 characters, any letters (it is written in backticks when it is not plain ASCII).
- `columns`: `null` for all the base table's columns, or a list of references, used only when there are no measures and no breakdowns.
- `sort[].by` names an `as` (or a column when there is no summary). `dir` is `asc` or `desc`. `limit` is `null` or a positive integer.

### The SQL it generates

The comp's question, exactly as the page shows it:

```sql
SELECT DATE_FORMAT(orders.created_at, '%Y-%m-01') AS month,
       SUM(orders.total - orders.discount) AS revenue,
       COUNT(*) AS orders_count
FROM orders
LEFT JOIN customers ON customers.id = orders.customer_id
WHERE orders.status = 'completed'
  AND orders.created_at >= DATE_FORMAT(CURDATE(), '%Y-%m-01') - INTERVAL 11 MONTH
  [[AND customers.city = {{city}}]]
GROUP BY month
ORDER BY month;
```

Generation rules:
- One clause per line, in a fixed order, so the pill-to-SQL link can map each choice to its lines and a developer reads familiar SQL.
- Names are qualified with their table and written bare. Backticks are added only when a name is a reserved word or is not plain ASCII.
- Fixed conditions come first, then the conditions tied to filters, each inside `[[ ]]`. When every condition is tied to a filter, the clause starts `WHERE TRUE`.
- Text values are written as quoted literals, with `'` doubled and `\` escaped, so they hold under either `NO_BACKSLASH_ESCAPES` setting. Numbers are written only after parsing as numbers, and dates only as `YYYY-MM-DD`.
- Date buckets:

  | Bucket | Expression |
  | --- | --- |
  | day | `DATE(col)` |
  | week | `DATE(col) - INTERVAL DAYOFWEEK(col) - 1 DAY` (Sunday) |
  | month | `DATE_FORMAT(col, '%Y-%m-01')` |
  | year | `YEAR(col)` |
- `GROUP BY` and `ORDER BY` use the result names, which MySQL and MariaDB accept.
- A computed column is written as its expression: inside the function in a measure, and in parentheses in a condition.
- No `LIMIT` unless the person sets one: the server's row limit applies as for any query.
- The text then passes the template, the guard, and the limits like hand-written SQL. Nothing in the run path changes.

## API and database needs (proposal)

1. **Storage:** a migration adds `widgets.builder_json TEXT NULL`.
   - `NULL` means a SQL card.
   - The card API gains `builder` (the object above, or `null`) on read and on create and update, sent to admins only, like `sql_query`.
   - The server checks the shape (`deny_unknown_fields`, the enums, the lengths) and returns `422 invalid_input` when it fails. It does not regenerate the SQL or compare it with `sql_query`; the dashboard always runs `sql_query`.
2. **Detaching:** saving with `builder: null` makes the card SQL only. No separate route.
3. **Schema for the editor:**
   - The builder reads `GET /projects/:id/schema`: tables, approximate rows, columns with type names, and foreign keys. That route answers only with `can_browse_tables`.
   - Recommended: let anyone who may edit the card read its project's schema, so the builder does not depend on the explorer switch.
   - The column type must keep `tinyint(1)` distinct from `tinyint`. Today `type` drops the size ("varchar", not "varchar(100)"), which would hide the yes-or-no columns.
4. **Opening a builder card:**
   - The editor regenerates the SQL from the definition and the current schema.
   - A reference to a missing table or column marks the pill as deleted (the state above); the saved card keeps running its stored SQL until someone fixes it.
   - When the regenerated text differs from `sql_query` for another reason (a newer generator version), the editor shows the new text and saves it on the next save.
5. **Explorer entry:** a frontend route such as `/editor/new?project=<id>&table=orders` that opens the new-card editor without a dashboard, then requires one before saving. Saving uses the existing create route with the chosen dashboard.
6. **Metabase import:** the translator writes this definition when a Metabase question fits it (one stage, no nested question), and SQL otherwise, per PROJECT_PLAN 2.15.
7. **Translations:** any new error code needs its `errors.<code>` line in `ar.json`.

## Open questions

1. **A third role.** Editing cards is admin-only today. The owner wants staff who do not know SQL to build questions. Is a role needed between admin and viewer, one that builds and edits cards in permitted folders without managing users, projects, or connections?
2. **Value suggestions in conditions.** A text condition takes typed values. Listing a column's values (`completed`, `pending`) needs a distinct-values query with limits, which overlaps the `design-filter-values` track. Shared or separate?
3. **Arabic display names for columns.** Names show as stored. Should an admin be able to give a column an Arabic label per project, shown beside the raw name in pickers?
4. **Automatic preview on large tables.** The builder reruns after each confirmed change. If a project's database is slow, should the owner be able to turn that off per project, or should the builder always wait for "تشغيل"?
5. **Week start.** Sunday is assumed for the week bucket. Is that right for every client?
6. **The same table twice** (for example `users` as buyer and as seller): left out of the first version. Is it needed for the 122 Metabase questions?
7. **OR between conditions.** Left to SQL in this design. The migration report will show how many of the 122 questions need it.
