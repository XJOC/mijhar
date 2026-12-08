# Click on a chart (drill): proposed rules

Status: **proposal**, from the `design-drill` track (PROJECT_PLAN 2.14, Metabase parity item 5). The reference page is `docs/design/drill-comp.html`. Nothing here is in `DESIGN.md` or `PROJECT_PLAN.md` yet: the design conversation moves the rules into `DESIGN.md`, and the manager moves the data, API, and import needs into the plan.

Today a click on a chart does nothing; only the tooltip shows. In Metabase a click on a column, point, or slice filters the dashboard by that value or shows the rows behind it. This proposal adds both, inside the dashboard world unchanged: graphite panels, 1px seams, no shadows, one working accent, Alyamama with JetBrains Mono for figures.

The track dealt three layouts from a ranked list of seven: rows on a page of their own, rows in a modal dialog, and the card flipping into its rows in place. The designer chose the page. A link reproduces it (Product Principle 2), the browser's Back and the phone's back gesture are the way out, and the full width fits an 8-column table that a modal or a 287px cell cannot hold. A modal interrupts a task that needs no protected focus, and a flipped card cannot work in a 1-column cell or in the phone's 2-column board. Filtering, the commoner action, stays on the board and needs no page at all.

## What the owner can decide in one line

- A click is **never configured per click and never asked about**: the card offers what is possible. A mark filters the dashboard when its column has the name of a dashboard filter, and opens rows when its card has a rows source.
- One action runs at once; two open a small menu; on touch a tap always opens the menu.
- Rows are always a page, never a panel over the board.

## Proposed DESIGN.md sections

### Clickable marks
A mark is what one value of the card's category column looks like: a column, a bar row, a point of a line, a slice, a funnel step, a table cell.

- **Connected column:** a mark is clickable when its card can do something with it.
  - *Filter:* the card's category column has the SQL name of one of the dashboard's filters. The value goes to that filter and is written to the link like any filter value. There is no mapping screen: the name is the mapping (PROJECT_PLAN 2.14 asks for "the filter of the same name").
  - *Rows:* the card has a rows source (see "Needs"), and the viewer may run the card.
  - A mark that can do neither is not a button: no pointer, no hover fill, no tooltip hint, not in the tab order. In the comp, the funnel is that card.
- **One value per click:** a click carries the category value only. A chart with several value series gives the same value whichever series the pointer is over, because series are columns, not values. The click never carries a value column.
- **Not clickable at all:** the empty state and error state (no marks), the KPI, the progress bar and the gauge (they have no category), a comparison series (`previous_*`), the legend of a line, a bar list's "و4 صفوف أخرى لا تتسع" line, the folded "أخرى" slice, a NULL or blank category (no filter can say it), a table header (it sorts), and any column of a table that has no filter of its name.
- **By type:**

| Type | What is the target | Hit area |
| --- | --- | --- |
| أعمدة (vertical) | one column per category | the whole slot of the category, from the baseline to the plot's top, plus its label, so a thin bar is easy to hit |
| أعمدة أفقية, and the bar list | one row per category | the whole row: label, track, and value |
| خطي, مساحة | one point per category (a day, a month) | the whole vertical slice nearest the pointer, with the crosshair and the 9px dot as the visible mark |
| دائري | one slice per category | the slice and its legend row are one target |
| قمع | one step per category | the whole step line and its track |
| جدول | a cell of a connected column | the cell's text, padded to 44px on touch; other cells are plain text |
| مركّب | as the line or the columns on its x axis | the whole slot, like vertical columns |
| مؤشر, تقدم, عدّاد | none | |

- **Time axes:** a time point is clickable only for **rows** unless a dashboard filter has the column's name. Writing "the period" from a point is left out of this proposal (see the questions).
- **Looks:** a clickable mark shows the pointer cursor and a hover state: in a chart, the hovered mark stays at full strength and the rest drop to 55%, as the combo chart's hover already does; in a list, the row takes the raised panel. The hover tooltip gains a last line after a seam, in label-small muted: "انقر لفلترة اللوحة بـ «الرياض»", "انقر لعرض الصفوف", or "انقر لعرض الخيارات" when there are two actions. A table cell underlines dotted and takes the panel on hover, with no tooltip.

### What a click does
- **One action:** it runs at once. A filter click writes the filter; a rows click opens the rows page.
- **Two actions** (a filter and rows): a menu opens at the pointer.
- **Touch:** a tap never runs an action by itself. It opens the menu, even when there is one action, because there is no hover to preview it. The menu is also the tooltip: its first line carries the value, as the tooltip does.
- **Already filtered by this value:** the filter row reads "إزالة فلتر «الرياض»" instead (the same menu, one verb), so a second click clears what the first set.
- A click on a mark runs no query by itself; the cards that use the filter run as they do for any filter change.

### The mark menu
The "جديد" menu's language, so there is nothing new to learn.
- **Shape:** 300px wide (at most the screen minus 16px), on the raised panel with a strong-seam border, a 6px radius, 4px padding, no shadow. It opens at the pointer, centred on it, 12px below it, and flips above when it would leave the screen. A vertical column's menu is the exception: it sits beside the column's slot (inline-end first, then inline-start, and under the slot on a phone), with its top 8px under the plot's top, so the clicked mark stays in view; a keyboard open uses the same place. It rises 4px over 120ms.
- **Header:** the value at inline-start in 600, and the card's figure for it at inline-end in muted mono with its unit ("3,120 طلباً"), over a seam.
- **Items:** an icon, a label, and a muted second line that says where the action lands. 52px rows (56px on touch).
  - "فلترة اللوحة بـ «الرياض»", with "يضبط فلتر «المدينة» لبطاقات اللوحة".
  - "إزالة فلتر «الرياض»", with "يعود فلتر «المدينة» إلى «كل المدن»".
  - "عرض الصفوف", with "طلبات «الرياض» بفلاتر اللوحة نفسها". The noun is the card's own (طلبات، سطور الطلبات).
- **Order:** filter first, rows second.
- **Closing:** Esc, a click outside, scrolling, or choosing. Esc returns focus to the mark. The click a tap sends after a menu opened by touch is ignored for 350ms, so a menu opened under the finger cannot pick its own item; a keyboard or mouse open has no such delay.

### Filtering from a mark
- **Writes:** the value replaces the filter's value. A filter that accepts several values is set to this one value; adding a value is left out (see the questions).
- **The lit mark:** once a connected filter has a value, the chart that drew the mark keeps that value at full strength and drops the others to 55%, with `aria-current="true"` on the mark. In a table the chosen cell is 600 with the inset accent ring, in the legend of a pie the chosen row takes the accent wash and the ring. This is the Inset Selection Rule. The chart is the filter's second control.
- **Which cards run:** the cards that use the filter show their skeleton, and the freshness line says "جارٍ التحديث". A card that does not use it stays as it is. The card whose mark was clicked runs again only if its own query uses the filter; a breakdown that is meant to stay whole (orders by city) simply leaves the filter out of its SQL.
- **The chip:** the filter's chip shows the new value and takes a 1.2s accent wash that fades. It is the only motion of the moment besides the skeletons.
- **The note:** one line under the filter bar, the board's own notice, exactly as the tab notice is drawn in DESIGN.md (panel, strong-seam border, 6px radius, an info icon in accent text, a close button):
  - "فُلترت اللوحة: المدينة الرياض، من «الطلبات حسب المدينة»." with "تراجع" and a close button.
  - It stays until the filter changes by any other route, or until it is closed. No timer.
  - A new click replaces it; one level of undo, to the value before the latest click.
  - It is a live region (`role="status"`), so a screen reader hears the same sentence.
- **Back:** a click-made filter change is one history entry, so the browser's Back and the phone's back gesture undo it. A change made in the filter bar replaces the entry as today.
- **Ways to clear:** "تراجع" on the note, "إزالة فلتر «…»" in the menu, the chip's own list, or Back.
- **A value the filter's list does not have:** the click can set a value the filter's values list no longer contains. The existing "not in the list now" state applies (DESIGN.md, filter value list). A list cut at 1,000 does not raise it.
- **A shared link** carries the value as any filter value does. The note is not part of the link.

### The rows page
Rows are a page of their own, `/dashboards/:id/rows`, with the dashboard's filters and the clicked value in the address, so the link reproduces it. The way back is the breadcrumb, "رجوع إلى اللوحة", and Back.

- **Header:** the breadcrumb ends with "الصفوف". The headline names the value ("الصفوف خلف «الرياض»", "الصفوف خلف 3 ديسمبر"). One muted line says where it comes from and what the card shows for it: "من بطاقة «الطلبات حسب المدينة». قيمتها في اللوحة 3,120 طلباً." The figure is mono. At inline-end: "رجوع إلى اللوحة", "نسخ الرابط مع الفلاتر", refresh, "تنزيل CSV".
- **Scope:** a row of read-only chips under the header, in the filter chip's shape without the chevron: the clicked condition first, with the accent border (it is the selected mark's value), then the dashboard's filters in force ("الفترة آخر 30 يوماً", "المدينة كل المدن", "القناة الكل"). A muted note at the end says they are the dashboard's own and change from the dashboard. The page has no filter controls of its own, and the clicked condition cannot be removed: the page is the rows behind this mark, and another value is one Back away.
- **Table:** the explorer's table inside a 6px seam-bordered panel.
  - It keeps every column the rows source returns, in its order. The clicked column stays, in muted ink, because the CSV carries it.
  - The header is 13px muted, 500, sticky inside the panel's scroll. A numeric column is mono and end-aligned, with a header aligned over it; IDs and times are muted mono; a date-time prints as MySQL prints it, in an LTR span. Status is a dot and a word.
  - It is not sortable. The order is the rows source's own, so what one person sees another sees.
  - The panel scrolls inside itself (at most 560px, at least 300px). On phones it fills the screen under the header and scrolls both ways, with the first column at inline-start.
- **Limit:** the page holds at most 1,000 rows or 256 KB, whichever comes first, in one request, as the filter-values route does. There is no "load more": the first 1,000 rows are one consistent read, and a second page would be a second read of data that may have moved. The panel is scrolled, and in the product it is virtualised.
  - Under the limit the footer says "284 صفاً".
  - At the limit it says "أول 1,000 صف. ملف CSV يحوي الصفوف كلها حتى 5,000." The 5,000 is the project's `max_rows` (the existing CSV message "تم تصدير أول 5,000 صف فقط" applies when the file is cut too).
  - The footer also says when the rows were read ("جُلبت 09:14:08", LTR mono). Rows are read fresh, not from the card's 60-second cache, so the count can differ from the card's figure by what changed meanwhile. The description above shows the card's figure so the difference is visible, not hidden.
- **CSV:** "تنزيل CSV" exports the same rows, not only the loaded ones, with the same limits, the formula protection, and the truncation header and message the card export already has. A line in the title row, in up green for 4 seconds, says it began: "بدأ تنزيل الملف: كل الصفوف حتى 5,000". It is disabled while the page shows no rows.
- **No SQL:** the page shows neither the card's SQL nor the rows source nor a filter syntax (the Editor-Only SQL Rule).

### States of the rows page
Each is a panel in the table's place; the header and the scope chips stay.
- **Loading:** the real header row and ten skeleton rows; the footer says "جارٍ تحميل الصفوف".
- **No rows:** "لا صفوف خلف «الرياض» بهذه الفلاتر" with one line: the card's figure may be older than the rows, which are read now, and a longer period or one filter fewer may help. Its action is "رجوع إلى اللوحة".
- **Error:** "تعذّر تحميل الصفوف" and one sentence on the cause ("انتهت مهلة الاستعلام بعد 10 ثوانٍ. جرّب فترة أقصر أو أعد المحاولة بعد قليل."), with "إعادة المحاولة". An admin also gets "فتح البطاقة في المحرر". No machine code.
- **Viewer without a permission for the card's project:** the existing card sentence, "لا تملك صلاحية هذه البطاقة، فبياناتها من مشروع آخر. اطلب صلاحيته من المسؤول"; on the board that card shows it in place of its marks, and a link to its rows shows it in the panel, under the heading "الصفوف تحتاج صلاحية على مشروع «المخزون»", with a line that the dashboard is unchanged.
- **A link to a card that no longer has rows:** "لم تعد هذه البطاقة تعرض صفوفاً"; the admin may have changed it since the link was sent. The action is "رجوع إلى اللوحة".
- **Board states:** while a card is loading, empty, or in error there are no marks, so nothing is clickable.

### Keyboard
Each chart is one tab stop; the arrow keys move inside it.
- **Marks that are buttons** (columns, bar rows, pie key rows, funnel rows, table cells): roving tabindex, so Tab enters the chart once. The chosen mark, when there is one, is the stop; otherwise the first. Arrows follow the picture: Right and Left in a left-to-right plot, Down and Up in a list, a table moves by cell. Home and End jump to the ends. Enter or Space is a click. The focus ring is the 2px accent outline.
- **The line:** its plot is one focusable `role="group"` with `aria-roledescription="رسم قابل للنقر"`. Left and Right move the crosshair and the tooltip one point; Home and End jump; Enter opens the menu or runs the one action. A polite live region reads each point: "30 نوفمبر، 43,400 ريال. اضغط Enter لعرض صفوف هذا اليوم".
- **The menu:** a `menu` with `menuitem`s. It takes focus on its first item, Up and Down and Home and End move, Esc closes and gives focus back to the mark, Tab closes.
- **The tooltip** shows on keyboard focus too, never covering the mark.
- **After a filter click** focus stays on the mark, so the next arrow key moves on from it.
- **After Back from rows,** focus and scroll return to the mark that was used, as they do after the search's `?card=`.

### Touch
- A tap on a mark opens the menu at once; a mis-tap costs one more tap on the outside. There is no hover state.
- A line's plot has `touch-action: pan-y`: a vertical swipe scrolls the page, and a horizontal press-and-drag scrubs the crosshair and the tooltip. Letting go opens the menu for the point under the finger.
- A hit area is never under 44px: bars take the whole slot, list rows grow to 48 to 56px, a pie key row and a table cell's button to 44px. On touch a bar list shows 4 rows at 48px each, and its tail line counts the rest.
- Card actions collapse into the "⋯" menu as the board already says.

### Phone
- The board is two columns as today, so a 1-wide chart takes both columns when it is a pie, a bar list, or a funnel.
- The filter bar's period chip takes the row without its dates, and the two chips share the next row.
- The note under the filters wraps: its text takes the first line, then "تراجع".
- The rows page is one column: the breadcrumb is the way back (the "رجوع" button is an icon), the scope chips stack with the clicked one alone on its row, and the table fills the screen under them and scrolls both ways.
- The menu is 56px per row and stays on the panel; there is no bottom sheet for a menu of two items. A menu of one item on touch is intended: a tap has no hover to preview the action, so the menu is the preview.

### Screen readers
- A clickable mark is a button with a sentence: "الرياض، 3,120 طلباً"; a mark with two actions is `aria-haspopup="menu"`. The chosen mark is `aria-current="true"`.
- A card that draws on canvas or SVG keeps its one `role="img"` sentence as DESIGN.md says. Where its marks are clickable the clickable layer is a real list of buttons (columns, rows, key rows), or the one focusable plot above.
- The filter note and the filter chip announce the change in one polite sentence: "فُلترت اللوحة: المدينة الرياض". Undo is announced the same way.
- A mark that is not clickable is plain text in the reading order and says nothing about clicking.

### In the card editor (not drawn; `editor-comp.html` is outside this track)
- **The connection line,** under the axis selects, one muted sentence per category column: "النقر على «city» يفلتر «المدينة»" when a dashboard filter has that SQL name, or "لا فلتر باسم «city». سمِّ الفلتر city ليعمل النقر." when none does. SQL names are allowed here, in the card editor (the Editor-Only SQL Rule).
- **The off switch,** "السماح بالنقر على هذه البطاقة", on by default, for a card whose column name meets a filter's by accident.
- **The rows source,** in the editor's SQL area as a second tab, "الصفوف عند النقر" (see "Needs"), with the same SQL block and a "تشغيل" that previews it for one value.
- Builder cards (`builder-comp.html`) need none of these three beyond the off switch: their rows come from the definition.

## Needs: database, API, import tool (proposal)

### Where the rows come from
The rows behind a mark are "the card's query with one more condition". For a card the builder made, that is exact: the same definition (`docs/design/builder.md`) with its `measures` and `breakdowns` removed, `columns` set to the base table's columns, and one more condition on the clicked breakdown (`column = value`, or for a date bucket `between start and next start`). The server generates the SQL as the builder does. For a hand-written SQL card, an aggregating query has no rows of its own, so the admin supplies a **rows source**: a second SQL, written like a card's (same filter syntax, same limits), that returns the detail rows and includes a column with the clicked column's name. The server wraps it, `SELECT * FROM (<rows sql>) AS drill WHERE drill.<column> = ?`, with the value bound, never concatenated, and the column name checked against the rows source's own result columns (a strict whitelist, as the explorer does).

### Database
1. `widgets.rows_sql TEXT NULL`: the rows source of a SQL card. `NULL` means the card has none (a builder card derives its rows). Admin-only on read, like `sql_query`. A new migration; no CHECK changes.
2. `visual_config.click`: `"auto"` (default) or `"off"`. A new optional field in the `serde` struct with `deny_unknown_fields`; old cards load unchanged.
3. No table for history, notes, or undo: all of it lives in the browser and the address.

### API
1. `GET /dashboards/:id`: each query card gains `rows: true | false`, true when the card has a rows source (or a builder definition) and the viewer may run it. The browser decides which marks are buttons from this, from the card's result columns, and from the dashboard's filter names (`filters[].name`), so **no other route is needed to know what is clickable**.
2. `POST /widgets/:id/rows`, new. Body `{ "filters": { … }, "by": { "column": "city", "value": "الرياض" } }`; `filters` as in `run`, `by.value` always text. Reply: the shape of `run`, `{ "columns", "rows", "truncated" }`.
   - Permission: the same as `run` (the dashboard's folder, and the card's project row when it differs). A viewer without it gets `403 forbidden` for that card; the explorer's `can_browse_tables` is not required.
   - Limits: the project's timeout and concurrency semaphore as any run; the output stops at 1,000 rows or 256 KB (`truncated: true` then). Rows are written one at a time into the output buffer; nothing holds the rows as a `Vec`.
   - Not cached: the values are many and rarely repeated, and the page shows the time it read.
   - A card without a rows source or a builder definition: `404 not_found`. A `by.column` that is not a result column of the rows source: `422 invalid_input`. A card of kind `text` or `heading`: `422 invalid_input`, as `run` does.
   - Logged with `query_logs.source = 'drill'` (the CHECK gains it, in a rebuild migration) and the card's `widget_id`.
3. `POST /widgets/:id/rows.csv`, new, with the body above. The same limits as `export.csv` (`max_rows`, `max_bytes`, the formula protection, the BOM, `X-Row-Count`, `X-Truncated`), fetched from JavaScript and saved as a Blob like the other exports.
4. No new error code is needed: `forbidden`, `not_found`, `invalid_input`, `query_timeout`, and the others exist. The Arabic sentence for "no rows source" is a browser-side one.
5. `PUT /admin/widgets/:id` accepts `rows_sql` and `visual_config.click`; `rows_sql` goes through the template, the guard, and the limits like `sql_query`. The editor's preview of it uses `preview-sql`.
6. The dashboard link: `?city=…` as today; the rows page adds the card and the value: `/dashboards/:id/rows?card=3&col=city&value=الرياض&…filters`. The view is a frontend route; the server serves the same page.

### Frontend (for the build track, not a decision)
- A mark layer shared by every chart type: one hook that returns the clickable state, the actions for a mark, the roving tabindex, and the menu, so the six chart types do not each grow their own.
- The Chart.js charts (vertical columns, line, area, pie) overlay a real list of buttons or one focusable plot; the HTML and SVG charts (bar list, horizontal bars, funnel, KPI line) are already DOM.
- The rows page reuses the explorer's table (TanStack Table with Virtual), without sort and search.
- The filter note and undo are state in the dashboard's filter store, with one history entry per click.

### Import tool
- Metabase's dashboard card `click_behavior` of the "update a dashboard filter" kind carries a source column and a target parameter. Mijhar's connection is by name, so the importer **names the column alias in the SQL it generates after the filter's SQL name** when the question is a structured one, and lists the card in the report as "النقر غير منقول" when it is native SQL whose column name differs from the filter's. The exact `click_behavior` keys must be confirmed against the export; this track did not read it.
- Metabase's "go to a dashboard, question, or URL" click behaviors are not carried over; the report names each card.
- A structured question the importer turns into a builder definition gets its rows free; one it turns into SQL has no rows source, and the report counts those.
- No new library, font, or table of any kind beyond the two columns above.

## Open questions for the owner
1. **A second SQL per card.** The rows of a hand-written aggregating card need a rows source, which an admin writes. Is a second SQL acceptable, or should rows exist only for builder and imported structured cards? (The proposal allows both.)
2. **Setting the period from a time point.** Metabase's "update a dashboard filter" on a time series sets the date filter to that day. Here a point only opens rows, unless a filter has the column's name. Should a point also offer "فلترة اللوحة بهذا اليوم", setting the period filter to one day? It would give the line card a single point.
3. **Adding values to a multi-value filter.** A click replaces the value. Looker adds with Cmd or Ctrl and a click, which touch cannot do. Should the menu offer "إضافة «جدة» إلى الفلتر" when the filter already has a value?
4. **Hint for the first-time viewer.** A mark shows nothing until the pointer reaches it, and a phone shows nothing until a tap. Is the hover state and the tooltip line enough, or should a card that is clickable carry a quiet hint?
5. **Rows are not cached and not sortable.** Should a viewer be able to sort the rows page by a column, at the price of a second read (server `ORDER BY`) or of sorting only the loaded rows?
6. **The 1,000-row page.** The proposal reuses the filter-values bound. Is a viewer who needs more satisfied by the CSV (up to the project's 5,000), or does the page need paging past 1,000?
7. **The `click: "off"` switch.** Is one per-card switch enough, or should an admin also be able to choose which of the two actions a card offers?
