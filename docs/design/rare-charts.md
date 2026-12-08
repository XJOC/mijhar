# Rare chart types: proposed rules

Status: **proposal**, from the `design-rare-charts` track (PROJECT_PLAN 2.14, Metabase parity item 8). The reference page is `docs/design/rare-charts-comp.html`. Nothing here is in `DESIGN.md` or `PROJECT_PLAN.md` yet: the design conversation moves the rules into `DESIGN.md`, and the manager moves the data, API and import needs into the plan. The owner was not asked about any of it; each assumption is listed at the end.

The trial import turned five Metabase cards into tables because Mijhar had no type to draw them:

| Metabase | Cards | Mijhar |
| --- | --- | --- |
| Sankey | 2 | new `sankey`, "تدفق" |
| Waterfall | 1 | new `waterfall`, "شلال" |
| Map | 1 | new `map`, "خريطة" |
| Pivot table | 1 | new `pivot`, "محوري" |

The picker grows from 11 types to 15, in five rows of three: مؤشر, تقدم, عدّاد; خطي, مساحة, أعمدة; أعمدة أفقية, مركّب, قمع; **شلال, تدفق, خريطة**; دائري, جدول, **محوري**.

No new package, font, map file or request to an outside service. The waterfall is Chart.js floating bars; the Sankey and the map are SVG and HTML drawn by small modules of ours; the pivot is HTML.

## What the owner can decide in one line

- **Sankey:** drawn by our own layered layout, about 150 lines, no library. A result too big for the drawing becomes a ranked list of flows, never a broken drawing.
- **Map:** one tile per administrative region of the Kingdom, in a fixed 4 by 5 compass grid, with no outline file. Real outlines stay a later upgrade, proposed below with size and licence.
- **Waterfall:** floating bars from zero, the totals in the accent, the changes in green and coral beside a signed figure.
- **Pivot:** one long result (a row column, a column column, a value column) turned into a grid in the browser, with totals. No second query language.
- **Editor:** after a run, the picker marks which of the four new types the result fits, and a type that does not fit says why in one Arabic sentence.

## Proposed DESIGN.md sections

### Value Ramp
One ramp for graded values, used by the map's tiles and the pivot's optional cell shading, and by nothing else. It is derived from the accent, so a white-label accent carries it.

- **Steps:** five, `color-mix(in oklab, accent N%, panel)` with N = 8, 22, 38, 56 and 80 in the dark theme, and 8, 22, 38, 56 and 76 in the light theme. They are derived values, not tokens, as the Accent Wash is.
- **Text on a step:** ink on steps 1 to 4 in both themes, and on step 5 `on-accent` in the dark theme and ink in the light theme. Measured on the default accent: 4.88:1 at the lowest in the dark theme (step 4) and 5.49:1 in the light theme (step 5). A client accent must keep 4.5:1 for each step's text, which the identity check already does for the accent's own three tokens.
- **Classes are equal-count (quantiles), not equal-width.** Orders by region are skewed (3,120 beside 33), and equal-width classes would paint twelve tiles the same step. Equal values share the lowest class among them.
- **The fill is a second encoding, never the only one.** Every tile and shaded cell prints its value, or sits beside a list that does (WCAG 1.4.11 does not need the fill to reach 3:1 against the panel; step 1 is 1.1:1 and is outlined by the tile's 1px strong seam).
- **The key:** under the map, "أقل", the lowest value in mono, the five swatches (18 by 8px, 2px radius, strong-seam border), the highest value in mono, "أكثر". It follows the reading direction. The pivot has no key, because every cell prints its figure.
- A comparison or a state is never drawn with the ramp.

### Waterfall
A running total drawn as floating bars: the start and the end on the baseline, the changes floating between them.

- **Columns:** a label column and one value column, in the query's order. The first row is either a change or a starting total (the editor's "الصف الأول"). The ending total is computed from the steps (the editor's "الإجمالي الختامي", on by default) and takes the name the card gives it, or "الإجمالي".
- **Plot:** a Chart.js bar chart with one dataset of `[from, to]` pairs and a per-bar colour. It is wrapped in LTR like every Chart.js chart, and follows the Chart axes rule (horizontal labels cut with an ellipsis, at most 6 value labels, one unit, a 1px strong-seam baseline at zero).
- **The axis always starts at zero.** A bridge between two large totals with small changes draws small floating bars; that is the truth of the data. The editor's "الصف الأول: تغيّر" draws only the changes from zero, with the net change as the end, for that case.
- **Colour:** totals take the accent (the primary series). A change takes up green or coral by `better` (the KPI's setting, "الارتفاع" by default): with "الانخفاض" a fall is green. A state colour is always paired with a word or a glyph (the Syntax State Rule): the figure above a bar is signed and carries a 7px filled triangle pointing the way the number moved ("▲ +142,800", "▼ −58,900", in mono 500, in the state colour, with a true minus). A total carries its figure with no triangle.
- **Connectors:** a 1px `prev` line from the end of each bar to the start of the next at the running total, because the running total is the reference (the Reference Mark Rule).
- **Shape:** bars are 62% of their slot, at most 60px, with the 2px hair radius at both ends (a floating bar has no baseline end to keep square).
- **Labels:** the figures show when a slot is 50px or wider (totals always, kept inside the plot: the first total's figure starts at the plot's start edge and the last ends at its end edge, so no figure runs over the axis labels). When there are too many bars for 50px slots, each change keeps only its triangle and the figure is in the tooltip.
- **Narrow cards draw rows.** When the slots would be under 50px and every bar can have a 22px row (a phone's full-width card with 7 bars, a 1-wide card), the bridge is drawn as rows, the way horizontal bars are: the name in full at inline-start (up to 40% of the width, then an ellipsis with the whole name in the tooltip), the 14px bar floating along its row from the running total's start to its end, the signed figure with its triangle at the bar's end in mono, a 1px `prev` connector between rows at the running total, and the zero baseline as a 1px strong-seam rule. There is no value axis: every row prints its figure. This is a layout of the same card, not a second type, and it is not wrapped in LTR for the names. A card narrower than 420px always draws rows and folds harder to keep them: as many rows as fit at 22px each (12 on a phone's 348px card), the smallest steps folded into «أخرى» as above, and the note under the plot names how many. A wider card keeps the upright plot even with 24 bars. The loading skeleton follows the same shape (22px rows below 420px, upright blocks above), and the 1-wide Sankey's skeleton is the flow list's rows. The legend (إجمالي, زيادة, نقصان, or "نقصان جيد" and "زيادة غير مرغوبة" with `better` "الانخفاض") sits above the plot in a card of 2 rows or more, and hides on phones as legends do.
- **Hover:** the hovered bar stays at full strength and the others drop to 55% (the combo chart's rule). The tooltip is the board's tooltip: the step's name, "زيادة" or "نقصان" with the signed figure in its state colour, and "الإجمالي بعد الخطوة" with the running total.
- **A negative running total** draws below the baseline with the same rules; the baseline is the zero line.
- **Order:** the query's order. Sorting belongs to the SQL.
- **Many steps:** at most 24 bars. Past 22 steps the smallest by size (the first total aside) fold into one step "أخرى (19)" placed last before the end total, so the running total is still true; the card says so under the plot ("«أخرى» تجمع 19 خطوة صغيرة. ملف CSV يحوي الخطوات كلها.") and the CSV carries every row. A 1-row card hides the note.
- **Size:** suited to 3 by 2 (2 by 2 draws fewer labels, 1 by 2 draws rows). On the phone the card spans the screen's width and draws rows.

### Sankey
Flow from a source to a target with a value, in two or more stages.

- **Columns:** a source column, a target column (both text) and a value column. A name that appears as a target and again as a source is one node. Extra columns are ignored.
- **Layout (ours, no library):** a layer per node by its longest path from a source; nodes with no outflow go to the last layer; the node's height is the larger of its inflow and outflow; four sweeps of barycentre ordering reduce crossings; a flow's thickness is its value on the same scale as the nodes. **The order inside a layer is the layout's, not the query's**, which is the one exception to "sorting belongs to the SQL" in this family.
- **A loop is not drawn.** The card shows one Arabic sentence naming a node on the loop: "في التدفق دورة: «أ» يعود إلى نفسه. يرسم هذا النوع تدفقاً باتجاه واحد من المصدر إلى الهدف."
- **Direction:** a flow is not time, so it is not wrapped in LTR: the first layer sits at inline-start and the flow runs toward inline-end, as horizontal bars do.
- **Keyboard and touch:** the chart is one tab stop; the arrow keys move through the nodes layer by layer, top to bottom, and Home and End jump. Focusing a node lights its flows as hovering does, and the highlight changes classes in place, so focus is never dropped. A tap on a node pins its highlight (a second tap releases it); on a first-layer node that is a mark, the tap also opens the mark menu. Flows carry no focus: their values are in the nodes' tooltips and in the flow list.
- **Colour:** one series, so the accent (the Chart Palette's single-series rule). Nodes are solid accent 10px wide with a 1.5px radius; flows are the accent at 26% (the Accent Wash family of derived values), 60% when lit; the rest of the drawing drops to a 10% tint and the unrelated nodes to `seam-strong`. Hovering a node lights all its flows and the nodes they join; hovering a flow lights it and its two ends.
- **Labels:** the first and last layers outside their nodes (the first at inline-start, the last at inline-end), middle layers at the inline-end side over the flows with a panel-coloured 3px halo. The name in the interface face, and under it the value in mono small muted when the node is 26px tall or more. A node under 12px is labelled only if it clears the label above it; otherwise its name is in the tooltip. A long name is cut with an ellipsis, whole in the tooltip.
- **Tooltips:** a flow: "<source> ← <target>", the value and the share of what leaves the source. A node: the value, or both the inflow and the outflow when they differ.
- **Fits when** the card is 300px wide or more and 2 rows or more, with at most 40 nodes and 120 flows (20 nodes in a card narrower than 400px: the labels of a 40-node flow would sit on its flows on a phone). **Otherwise it is a flow list:** one row per flow, the largest first, the source and a chevron toward inline-end and the target, the value in mono, and a 6px accent track under the row scaled to the largest flow; whole rows only, the rest counted ("و25 تدفقاً آخر لا يتسع"). Past the node or flow limit the list gets one muted bordered line above it: "النتيجة أكبر من حد الرسم في بطاقة بهذا العرض، وهو 40 عقدة و120 تدفقاً. تظهر أكبر التدفقات هنا." (20 nodes in a narrow card) The flow list is the Sankey's small size and its overflow, and the phone uses it when the flow has more than three layers.
- **Size:** suited to 2 by 2 or larger; 1 by 2 shows the list.

### Map
Regions with a value. The Kingdom's 13 administrative regions, one tile each.

- **Why tiles:** a real outline gives Riyadh and the Eastern Province most of the ink and leaves Al-Baha, Najran and Jazan a few pixels, which cannot hold a name, a value or a 44px touch target. A tile grid gives every region the same weight and keeps the compass order. It needs no outline file, no licence and no geometry that could be drawn wrong. The cost, which the proposal accepts: it is not a coastline.
- **The grid:** 4 columns by 5 rows, wrapped in LTR (a map does not turn with the language), each tile filling its cell, so the tiles stretch to the card and are not forced square:

| Row | Column 1 | Column 2 | Column 3 | Column 4 |
| --- | --- | --- | --- | --- |
| 1 | تبوك | الجوف | الحدود الشمالية | |
| 2 | المدينة المنورة | حائل | القصيم | |
| 3 | مكة المكرمة | | الرياض | المنطقة الشرقية |
| 4 | الباحة | عسير | نجران | |
| 5 | جازان | | | |

  Columns are listed from the west (the grid's left). A region absent from the result draws a dashed seam tile with "—" and no fill.
- **A tile:** the short name (the interface face, 12px, weight 500; "الشمالية", "المدينة", "مكة", "الشرقية" are the short forms, the full name is in the tooltip and the screen-reader label) and the value in mono small, on a Value Ramp step, with a 1px strong-seam border and a 4px radius. The value hides in a card narrower than 250px or when the list is shown.
- **With the list:** a card 460px wide or more and 2 rows or more adds a ranked list at inline-end (42% of the width): the full name, the value in mono, a 6px accent track under it; whole rows only, the rest counted ("و7 مناطق أخرى لا تتسع"). The tiles then show only names.
- **Names:** matched by the folding of ⌘K search plus these: the word "منطقة" at the start and the leading "ال" are dropped, so "منطقة الرياض", "الرياض" and "رياض" are one region, and both the full and the short name of each region match. A repeated region takes its first row. A name that matches nothing is not guessed: under the map a line says "أسماء لا تطابق منطقة (2 من 15) ولم تُحسب: «نيوم»، «الخرج»." (the first three, then "و4 غيرها"). A 1-row card hides the line; the editor's preview always shows it.
- **Cities are not mapped.** A city needs coordinates or a gazetteer; a query that wants a map groups by region in its SQL. A result whose column holds no region names shows the card problem below.
- **Hover:** the hovered tile stays at full strength, the others drop to 55%.
- **Size:** suited to 1 by 2 (names and values only) and 2 by 2 (with the list). A 1-row card is not offered: five rows of tiles cannot be read in 174px.

### Pivot table
A cross-tab inside the board's table card: the Data table rules apply (header 13px muted 500, rows 14px, mono end-aligned figures, grid-colour row rules, raised-panel row hover), bleeding to the cell edges.

- **Columns:** a row column, a column column (both text or date) and a value column. The query returns one row per pair (the aggregation is the SQL's); a repeated pair takes its first row, and a missing pair draws "—" in muted. A pair with 0 draws "0".
- **Head:** the corner cell holds the row column's name (and the riyal symbol when the value is money: one symbol for the grid, not one per cell, as one axis has one unit); above the column values a first header row names the column column, centred, in label-small. Totals head the last column.
- **Totals:** "مجموع كل صف" at inline-end and "مجموع كل عمود" in a last row, each optional (both on by default), in 600 ink, set off by a strong seam. The grand total carries the riyal symbol when money. **Totals are sums.** A ratio or an average must not be pivoted with totals on; the editor says so under the switches.
- **Pinned:** the header rows, the row-name column, the totals column and the totals row stay in view when the grid scrolls, in both directions. On the phone the totals column scrolls with the grid, so the first columns are not crowded out.
- **Shading (optional, off for a new card; an existing card keeps its saved choice):** "تظليل الخلايا بالقيمة" paints each data cell with the Value Ramp, quantile classes over the data cells; totals are never shaded.
- **Clicks:** a row-name cell is a mark when the row column has the name of a dashboard filter, and a column-name cell opens rows; a data cell carries two values, so it is not clickable (drill.md's one value per click). The row-name cell lit by a filter takes 600 and the inset 1px accent ring.
- **Limits:** at most 24 column values and 500 rows. Past either, the card draws nothing partial and says so in one sentence: "المحوري يرسم حتى 24 عموداً و500 صف، وهذه النتيجة فيها 61 عموداً." An admin also gets "فتح في المحرر"; how to narrow the result is the editor's hint, not the board's. Totals over a partial grid would be false, which is why it refuses instead of cutting. Rows are virtualised (TanStack Virtual) past 100.
- **Size:** suited to 3 by 2 or 4 by 2; 2 by 2 holds 3 columns before it scrolls. A 1-wide card scrolls sideways.

### Picker and the result fit
- **Fit marks:** after a run, a new type's tile whose shape matches the result carries a 12px check glyph at its inline-end top corner, and a line under the grid says "يناسب نتيجتك: تدفق، محوري" (or "نتيجتك لا تناسب أياً من الأنواع الأربعة الجديدة"). The mark is a 14px check in ink at stroke 2.4, not a colour; the tile's accessible name gains "يناسب نتيجتك", the line under the grid is a polite live region, and the other 11 tiles are unchanged. A tile without the mark can still be picked.
- **Fit rules** (counts are of the result's columns; text includes dates):

| Type | Fits when |
| --- | --- |
| شلال | one text column, one numeric column, 3 rows or more |
| تدفق | two text columns and at least one numeric column |
| خريطة | one text column whose values match region names, and one numeric column |
| محوري | two text columns and at least one numeric column |

  Sankey and pivot share a shape and both show the mark: the analyst knows which one they mean.
- **When the picked type does not fit,** the card and the settings column show one sentence, and nothing is guessed:
  - شلال: "الشلال يحتاج عمود تسميات واحداً وعمود قيمة رقمياً. نتيجة هذا الاستعلام فيها عمودان نصيان وعمود رقمي واحد."
  - تدفق: "التدفق يحتاج عمودين نصيين للمصدر والهدف وعمود قيمة رقمياً. نتيجة هذا الاستعلام فيها عمود نصي واحد وعمود رقمي واحد."
  - خريطة: "لم نجد أسماء مناطق المملكة في عمود `city`. تقرأ الخريطة أسماء المناطق الثلاث عشرة، مثل «الرياض» أو «منطقة مكة المكرمة»." (the column name is allowed here: this is the card editor)
  - محوري: "المحوري يحتاج عمودين نصيين للصفوف والأعمدة وعمود قيمة رقمياً. نتيجة هذا الاستعلام فيها عمود نصي واحد وعمود رقمي واحد."
- **Columns group** (the settings column), per type:
  - *شلال:* التسميات (select), عمود القيمة (radio), الصف الأول ("تغيّر | إجمالي ابتدائي"), a checkbox "الإجمالي الختامي", الاتجاه الأفضل, the amount checklist.
  - *تدفق:* المصدر, الهدف (selects), عمود القيمة, a hint on the 40-node limit and on loops.
  - *خريطة:* المنطقة (select), عمود القيمة, a hint on name matching, the amount checklist.
  - *محوري:* الصفوف, الأعمدة (selects), عمود القيمة, "المجاميع" with "مجموع كل صف" and "مجموع كل عمود", "تظليل الخلايا بالقيمة", a hint on limits and that totals are sums, the amount checklist.
- **Size line** ("يناسبه"): شلال 3 أعمدة وصفان; تدفق عمودان وصفان (a narrower card draws the flow list); خريطة عمود واحد وصفان, or عمودان وصفان for the list; محوري 3 أعمدة وصفان.

### Clicking a mark (drill.md applied)
Clickability follows drill.md: a mark is clickable when its category column has the name of a dashboard filter (filter) or its card has a rows source (rows); otherwise it is plain.

| Type | Mark | Hit area | Not clickable |
| --- | --- | --- | --- |
| شلال | one step | the whole slot, from the plot's top to the axis | the totals (they are not a category value) |
| تدفق | a first-layer node, when the source column is connected | the node, padded to 16px wide | flows (two values), nodes of later layers, the flow list |
| خريطة | a region tile | the tile | an empty tile |
| محوري | a row-name cell (filter and rows), a column-name cell (rows) | the cell's text, 44px on touch | data cells, totals |

Hover shows the board's tooltip with its last line (drill.md); a mark with two actions opens the mark menu, with one it runs at once, and touch always opens the menu. The menu header carries the figure with its unit ("3,120 طلباً"; a money figure carries the riyal symbol), the rows item names the card's noun ("طلبات «الرياض» بفلاتر اللوحة نفسها"), the arrow keys, Home and End move through the items, Esc returns focus to the mark, and scrolling or Tab closes it. Each card's noun comes with its rows source; a card without one says "صفوف". A lit mark keeps full strength and the rest drop to 55%, with the inset accent ring on a tile and a cell, and the Sankey lights the node and its flows.

### Four states and limits
| Type | Loading | Empty | Error |
| --- | --- | --- | --- |
| شلال | floating blocks at different heights | "لا توجد خطوات لهذه الفلاتر…" | the board's error sentence and retry |
| تدفق | three columns of blocks | "لا توجد تدفقات لهذه الفلاتر…" | the same |
| خريطة | the 4 by 5 grid of skeleton tiles | "لا توجد مناطق لهذه الفلاتر…" | the same |
| محوري | a header bar and row bars | "لا توجد صفوف لهذه الفلاتر…" | the same |

Each follows the board's state rules (a 290px minimum in the first three states, empty explains and offers the next step, error offers "إعادة المحاولة" and, to an admin, "فتح في المحرر", never a code).

| Type | Reads at most | Draws at most | Past the limit |
| --- | --- | --- | --- |
| شلال | the rows the project allows (5,000) | 24 bars | the smallest steps fold into "أخرى"; the note names how many |
| تدفق | the same | 40 nodes (20 under 400px wide), 120 flows | the ranked flow list with a bordered note; whole rows, the rest counted |
| خريطة | the same | 13 regions | names that match nothing are counted under the map |
| محوري | the same | 24 columns, 500 rows | one Arabic sentence, nothing partial |

All four are computed in the browser from the one result the card already fetches: no new request, no new query, and no state on the server. The work is linear in the rows, apart from the Sankey layout, which is linear in flows times 4 sweeps (not measured here; the build track measures it on 40 nodes and 120 flows and reports the time). The server's existing limits (rows and bytes per run) bound the input.

### Screen readers
Each card that draws on canvas or SVG has `role="img"` and one Arabic sentence built from its data; the pivot is a real table with `scope` on its headers, and the map's tiles and the Sankey's nodes are focusable buttons only when clickable.
- **Waterfall:** "شلال: جسر صافي الربح من نوفمبر إلى ديسمبر، من صافي ربح نوفمبر 184,200 إلى صافي ربح ديسمبر 218,300 في 5 خطوات. أكبر زيادة زيادة المبيعات +142,800، وأكبر نقصان ارتفاع التسويق −58,900."
- **Sankey:** "تدفق: من أين يصل الزوار وأين ينتهون، 12 عقدة في 3 مراحل، يدخل 48,200 جلسة من 5 مصادر. أكبر تدفق من بحث مجاني إلى إلكترونيات بقيمة 6,900." The flow list is a real `ul`.
- **Map:** "خريطة المناطق: الطلبات حسب المنطقة، 13 من 13 منطقة. الأعلى الرياض 3,120، والأدنى الحدود الشمالية 33." Each tile's label is "الرياض، 3,120".
- **Pivot:** "جدول محوري: الإيرادات حسب المنطقة والشهر، 7 صفوف و3 أعمدة. الأعلى الرياض في ديسمبر 412,300." The scroll region is focusable (`tabindex="0"`, `role="region"`) with this label.

The editor shows the same sentence in "لقارئ الشاشة".

### Phone (760px and below)
All four span the full width of the 2-column board. The cards' freshness text is hidden on phones, as DESIGN.md already says, so a long title keeps its line. The waterfall draws rows with every name and signed figure in full (see Waterfall) and hides its legend, because the triangles and signs already pair each colour with a glyph; the map shows names and values in 4 columns of wider tiles; the Sankey draws up to 20 nodes and shows the list above that; the pivot scrolls both ways with the row-name column pinned and 10px cell padding.

## Needs: database, API, import tool (proposal)

### Database
1. `widgets.chart_type` CHECK gains `waterfall`, `sankey`, `map`, `pivot`. SQLite cannot alter a CHECK in place, so the migration rebuilds `widgets` in a new migration file, as charts.md proposes for its five; the two proposals should share one migration.
2. New optional `visual_config` fields, read and written through the `serde` struct with `deny_unknown_fields` (old cards load unchanged):

| Field | Types | Shape | Default |
| --- | --- | --- | --- |
| `first_is_total` | waterfall | `true` or `false` | `false` |
| `end_total` | waterfall | `true` or `false` | `true` |
| `better` | waterfall | `"up"` or `"down"` | `"up"` (the KPI's field, reused) |
| `source` | sankey | text column name | the first text column |
| `target` | sankey | text column name | the second text column |
| `row_col` | pivot | text column name | the first text column |
| `col_col` | pivot | text column name | the second text column |
| `totals` | pivot | `{ "rows": true, "cols": true }` | both `true` |
| `shade` | pivot | `true` or `false` | `false` |

  `x` and `y` (and `money`) are reused as the label and value columns. Saving rejects a `source` equal to `target`, a `row_col` equal to `col_col`, and a column name that is not in the last run's result.
3. No table, no index, no cache entry. A map keeps no geometry in the database.

### API
None. The browser reads the card's existing `run` reply (`{ columns, rows, truncated }`) and does the arithmetic. The Arabic problem sentences above are browser-side card problems, as charts.md's are, so `check-rules` needs no new `errors.<code>` line; each sentence goes into `ar.json`. A pivot's CSV stays the long result as returned (the file a person feeds to another tool), and a PDF or Excel export of a rare card follows share.md's rule that the server does not draw charts: Excel carries the rows, and the PDF carries what the print layout shows.

### Import tool
The Metabase setting keys below are the ones Metabase documents; the import track must confirm each against the export (this track did not read it).

| Metabase `display` | Settings read | Mijhar |
| --- | --- | --- |
| `waterfall` | the dimension to `x`, the metric to `y`; `waterfall.show_total` to `end_total`; increase, decrease and total colours are not carried | `waterfall` |
| `sankey` | the source, target and value column settings to `source`, `target` and `y` | `sankey` |
| `map` with `map.type` of `region` | the region column to `x`, the metric to `y`; a custom region map or a world or US map is not carried | `map` when the values match the Kingdom's regions, else `table` |
| `map` with `pin` or `grid` | latitude and longitude | not carried: `table`, and the report names the card |
| `pivot` | `pivot_table.column_split` rows and columns to `row_col` and `col_col`, the first measure to `y`; `pivot_table.show_row_totals` and `show_column_totals` to `totals` | `pivot` when it has one row column, one column column and one measure; subtotals, collapsed groups and extra measures are not carried and the report counts them |

A Metabase pivot is built in the query builder, not in SQL (Metabase's own docs say so), so the importer, which turns a structured question into a builder definition or SQL, must turn its breakouts into a SELECT with one row per pair.

### Library and file proposals (none is needed; none is assumed)
- **A Chart.js Sankey plugin** (`chartjs-chart-sankey` 0.25.0): MIT, 33.5 KB minified and 13.1 KB gzipped by the Bundlephobia measure, peer `chart.js` 3.3 or later. It would replace our layout module (about 150 lines) and the flow-list fallback would remain. Not proposed: its drawing does not follow the one-accent, flow-list or RTL rules without wrapping, and the plan's library list is closed.
- **A real outline file for the map:** Natural Earth's admin-1 layer for Saudi Arabia is public domain (its terms of use: "in the public domain", no attribution required), 13 polygons. Simplified to SVG path strings in one TypeScript module it would likely be tens of kilobytes; that size is an estimate to be measured after simplification, not a measurement. The data contract is the same (a region name and a value), so the tile grid can be swapped for outlines without touching the editor or the saved cards. Names would still need the matching table above.
- **City-level maps** would need a gazetteer of coordinates (a file of its own, with its own licence). Not proposed.

## Research (what each product does, for the function, not the look)
- **Metabase pivot table** ([docs](https://www.metabase.com/docs/latest/questions/visualizations/pivot-table)): fields are assigned to rows, columns and measures; subtotals and grand totals can be switched off; groups collapse; a pivot over the limit says "Too many rows for a pivot table"; heat shading is conditional formatting that skips totals. Taken: rows, columns and a measure, optional totals, refusing past a limit instead of cutting, totals never shaded. Left: subtotals and collapse (not in v1).
- **Metabase waterfall** ([docs](https://www.metabase.com/docs/latest/questions/visualizations/waterfall-chart)) and **Power BI waterfall** ([docs](https://learn.microsoft.com/en-us/power-bi/visuals/power-bi-visualization-waterfall-charts)): one metric by one dimension; increase, decrease and total are coloured differently; the initial and final columns start from the axis and the middle ones float; a "show total" switch; Power BI folds the smallest breakdowns into "Other". Taken: totals on the baseline, the end-total switch, folding into "أخرى". Changed: colours follow `better`, and a signed figure with a triangle pairs every state colour.
- **Metabase Sankey** ([docs](https://www.metabase.com/docs/latest/questions/visualizations/sankey)): three columns (source, target, value); a loop makes the chart fail; edge labels, alignment and edge colour are settings. Taken: the three-column contract, the loop being refused with a message. Changed: one accent instead of a colour setting, and a ranked list instead of a failure when there is too much.
- **Metabase map** ([docs](https://www.metabase.com/docs/latest/questions/visualizations/map)): pin, grid and region maps; a region map needs a region name that matches exactly and a metric; custom regions are uploaded GeoJSON. Taken: region name plus a metric. Changed: names are matched after Arabic folding and the misses are counted instead of silently dropped, and the shapes are tiles.
- **Tile grid maps** ([European Data Portal, how tiles and mosaics make fairer maps](https://data.europa.eu/en/publications/datastories/how-tiles-and-mosaics-make-fairer-maps-uneven-areas)): every unit gets the same footprint, so small units stay readable; the cost is that coastlines and exact borders disappear while the rough compass order stays. This is the reason for the map's tiles.
- **Apache Superset pivot table v2**: heatmap and bar shading inside the pivot (reported by the gallery and a search summary, not read from the product). Taken: optional shading inside the grid.

## Open questions for the owner
1. **The map's shape.** The proposal draws tiles, not outlines. Is that enough for the one Metabase map, or are real outlines wanted (the file and licence above)? Assumed: tiles are enough for v1.
2. **Cities.** The map takes regions only. Does the Metabase map card, once the export is read, plot cities or regions? Assumed: regions.
3. **The waterfall's axis from zero.** A bridge between two large totals draws small bars. Assumed: honest zero, with "الصف الأول: تغيّر" as the way to see only the changes. Is a broken axis wanted instead?
4. **Pivot depth.** One row column and one column column, no subtotals, no collapsing groups. Assumed: enough for the one pivot card; the report from the import says what was lost.
5. **A pivot data cell** carries two values, so it is not clickable. Should it open rows for the pair, which needs `by` to take two columns in drill.md's `rows` route? Assumed: no.
6. **The pivot's CSV** is the long result, not the cross-tab. Assumed: the long result.
7. **Sankey order.** The layout orders nodes inside a layer to reduce crossings instead of keeping the query's order. Assumed: acceptable for a flow.
8. **Totals are sums.** A pivot of a ratio with totals on would mislead; the proposal only warns. Should a column named like a rate switch totals off by itself?
9. **Waterfall subtotals** (a middle total bar) are not in the proposal. Needed?
10. **Region names in English** or as codes (`RIY`) are not matched. Assumed: Arabic names only, as the owner's databases hold them; the import report would say otherwise.
11. **Sankey stage names.** A flow of three stages shows no heading over its columns (the query's two columns do not name stages). Should the editor take an optional name per stage?
