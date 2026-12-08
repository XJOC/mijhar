# New chart types: proposed rules

> Proposal, not a decision. The design session moves the rules below into `DESIGN.md` once the owner accepts `docs/design/charts-comp.html`, and the manager moves the data needs into `PROJECT_PLAN.md`. The comp draws every type at every size; this file states the rules the comp follows.

The last trial import turned 20 Metabase cards into tables because Mijhar had no type to draw them. This proposal adds five types and widens one:

| Metabase | Cards | Mijhar |
| --- | --- | --- |
| Trend (smart scalar) | 16 | KPI, in its new "series" mode |
| Row | 14 | new `hbar`, "أعمدة أفقية" |
| Combo | 3 | new `combo`, "مركّب" |
| Funnel | 3 | new `funnel`, "قمع" |
| Gauge and progress | 3 | new `gauge`, "عدّاد", and new `progress`, "تقدم" |

The picker grows from 6 types to 11.

## Rules for DESIGN.md

The text below is written for the Components section of `DESIGN.md`, after "Bar list".

### The Reference Mark Rule
Every new type draws its figure against what it is measured by, and that reference always takes `prev`, the comparison grey: the previous period's point on a KPI line, the goal tick on a progress track, the first step's full track behind each funnel step, the band scale around a gauge. Colour states the verdict only with a glyph or a word beside it (the Syntax State Rule). No type has a hero number, a needle dial, a 3D or trapezoid funnel, or a decorative gradient.

### KPI over a time series
The KPI type gains a mode. "قيمة واحدة" is today's KPI (one row, one column or `current_value` and `previous_value`). "سلسلة زمنية" reads a date column and one value column and compares the last row with the one before it. It is a mode, not a new type, because the reader sees the same thing: a figure and its change. Only the shape of the result differs, and that is the editor's business.

- **Head:** the card title in ink-2 at 500, then the period of the figure as muted metadata ("ديسمبر", "أسبوع 30 نوفمبر"), written as the Chart axes rule writes dates. The period hides when the cell is narrower than 240px, because the comparison line names the period before it.
- **Figure:** the KPI figure, with the riyal symbol when the value column is in `visual_config.money`.
- **Change line:** the filled triangle and signed percentage, then "مقابل" with the previous value and "في" with its period ("مقابل 1,142,700 في نوفمبر"). The comparison wraps to its own line in a narrow cell and is never hidden.
- **Colour of the change:** `better` decides it. With "الارتفاع" (the default) a rise is green and a fall coral. With "الانخفاض" (returns, costs, delivery days) a fall is green. The triangle always points the way the number moved.
- **The line:** a 1.75px accent line of the whole series, no axes, in an LTR wrapper so time runs left to right. The two compared points are marked: the last as a 9px accent dot with a 2px panel halo, the one before as a 7px hollow `prev` ring, joined by a dashed `prev` rule at the previous value's height, so the gap between them is the change.
  - 1 row and 400px of content or wider: the line sits beside the figure block, at inline-end, filling the cell's height.
  - 1 row, 300 to 400px wide, with 40px or more left under the change line (a 2-wide card on the phone, where freshness is hidden): a short line under the figure, without period labels.
  - Otherwise in 1 row (a 1-wide card): no line.
  - 2 rows or more: the line runs under the figure across the cell, with the first and last period under it in label-small, and once it is 120px tall or more, faint `grid` rules at its highest and lowest values with those values in mono small at its left.
  - Hover moves the compared pair: any point is marked against the one before it, and a tooltip gives both values and the change. The tooltip sits beside the pair, never over it: after the current point, or before the previous one past 55% of the width, and at the plot's bottom when the pair is in its upper half. The last point keeps a small accent dot while another pair is marked.
- **Freshness:** the muted freshness line closes the cell, as in every KPI. It hides on phones, as legends and freshness do.
- **Rows:** fewer than 2 rows shows the figure without a change line. A NULL value takes the KPI's NULL rule.

### Progress bar
- **Figure:** the KPI figure, then "من" and the goal in muted figure style ("431,200 من 500,000").
- **Track:** 12px, `grid` colour, square at inline-start and rounded 3px at inline-end. The fill is the accent and grows from inline-start, like the bar list.
- **Goal tick:** a 2px `prev` tick 22px tall at the goal's place, with a 2px panel halo so it reads over the fill.
- **Under the track:** "86.2% من الهدف" (the percentage in mono 500) at inline-start, and "المتبقي 68,800" at inline-end. Under 230px of content only the percentage stays.
- **Past the goal:** the track's scale becomes the value, so the goal tick moves inward. The accent fills to the tick, a 2px gap follows, and the overshoot continues in green (coral when `better` is "الانخفاض", for a budget). The line under it reads "▲ تجاوز الهدف بـ7.7%" in the same colour, and "الهدف 500,000" at inline-end.
- **Size:** suited to 1 by 1 or 2 by 1. In a taller cell the block stays at the top, like a KPI.

### Gauge
- **Shape:** a 180-degree arc in an LTR wrapper, filling clockwise from the minimum at the left to the maximum at the right, as a physical dial does. The track is `grid`, the value arc is the accent (the gauge's one data series), 9 to 14px wide (a seventh of the radius), and a 2px ink tick marks the value's end.
- **Bands:** always three, set by two boundaries, drawn as a ring just outside the arc with hairline breaks at the boundaries. The ring is the scale the value is read against, so it is `prev` at 2px; only the band the value sits in is tinted, 4px, in its state colour (coral, amber or green). The dial never shows all three state colours at once. "الاتجاه الأفضل" decides the order: with "الارتفاع" the bands are ضعيف, متوسط, جيد from the minimum, and with "الانخفاض" they reverse.
- **Inside the arc:** the KPI figure, and under it the band's name in its colour ("جيد"). A value past the maximum fills the arc and reads "فوق الحد الأعلى"; below the minimum, "تحت الحد الأدنى". The value tick stops at the arc's inner edge, and under a 70px radius the figure sits lower, so the tick never touches it.
- **Labels:** the minimum and maximum under the arc's ends, and each boundary just outside the ring, in mono small muted, when the gauge is 120px tall or more.
- **Key:** the three bands with an 8px swatch, the name and the range in mono ("جيد 80–100"); the current band's swatch takes its state colour and its text ink at 500, and the other swatches are `prev`. It sits beside the gauge in a 1-row cell 400px or wider, and under it in a cell of 2 rows or more. A 1 by 1 gauge has no key, because the band's name inside the arc already says it.
- **Size:** the radius stops at 130px. The gauge centres in its cell.

### Horizontal bars
A new type for ranked categories, many rows, or up to five series. The bar list stays as the "أعمدة" type's drawing for a few categories with one series.
- **Direction:** the category labels sit at inline-start (the right in Arabic), and the bars grow from them toward inline-end, so the eye reads label, then bar, then value, in reading order. The chart is not wrapped in LTR: categories are not time.
- **Rows:** each row has the label, then the track. A 1px `seam-strong` baseline runs down the track's start edge, unbroken from row to row. One series draws a 16px bar with the value in mono at its end. Two to five series draw 8px bars stacked inside the row, each with its own value in mono small; a comparison series (`previous_*`) draws in `prev` and its value in muted, and the others take the accent (one) or the Chart Palette slots.
- **Long labels:** the label column is as wide as its longest label up to 40% of the cell, and a longer label is cut at its end with an ellipsis and shows whole in its title.
- **Narrow cell (under 320px):** each row stacks, as in the bar list: the label (and, with one series, its value) on one line, then the bars across the row.
- **Order and length:** rows keep the query's order (sorting belongs to the SQL). The card shows whole rows only: rows that do not fit are dropped from the end and counted on a muted last line ("و3 صفوف أخرى لا تتسع"), never cut in half. The CSV and the editor's rows tab carry every row. This replaces the scroll-inside-the-card rule for this type.
- **Legend and footer:** the legend sits above the rows when there are two series or more and the cell is 2 rows tall or more, on the phone too, because no axis mark names the series. The footer carries the first series' total over every row, shown or not, and the freshness; a 1-row cell drops the footer so the rows get the room.

### Bars with a line
- **One plot, LTR:** time or categories run left to right, as in every Chart.js chart.
- **Which is which:** the editor sets each value column to "أعمدة" or "خط". By default the first value column is bars and the rest are lines. Bars draw first; lines draw over them with a 5px panel-coloured halo under a 2px stroke, so a line stays readable where it crosses a bar.
- **Colours:** the Chart Palette slots in series order (slot 1 the first bars, slot 2 the first line); a comparison column takes `prev`.
- **Axes:** one axis when every series shares it. When a line is set "على محور ثانٍ", the bars' axis stays at the left and the line's axis goes to the right, both with the Chart axes rules (at most 6 labels, one unit per axis, 3 labels in a 1-row card), and the gridlines follow the left axis, the right axis's labels sitting on the same gridlines. The editor turns the second axis on by itself when the largest values differ by more than 10 times, and the admin can turn it off.
- **Naming the axes:** above each axis sits the swatch of its series (a square for bars, a short line for a line) and its unit (the riyal symbol, "%"). These marks stay in a 1-row card, where the legend is hidden, so the two scales are never confused.
- **Legend:** above the plot at inline-start; a line on the second axis adds "المحور الأيمن" in muted.
- **Hover:** one crosshair, the hovered bars at full colour and the rest at 55%, a dot on each line, and one tooltip with every series' value in mono. The tooltip flips past 55% of the width, as in the line chart.
- **Narrow plot (under 260px):** the time axis shows only its first and last labels, anchored to the plot's ends.

### Funnel
- **Rows (default):** each step is a line with its name at inline-start, its count in mono, and its share of the first step in mono 500 at inline-end ("17.4%"); under it a 10px track in `grid`, the full width of the first step, with the step's accent fill from inline-start. The empty part of each track is what that step has lost since the first.
- **Between steps:** a muted line with a down arrow and the conversion from the step before ("28.1% من السابقة"). The lowest conversion in the funnel turns coral, takes a down triangle and adds "أكبر انخفاض بين المراحل", after the comma, so the percentage stays the share that remained.
- **Across (a 1-row cell 480px or wider):** the steps sit side by side from inline-start, divided by seams, each with its conversion above it (a chevron toward inline-end, the percentage, and "من السابقة" from 760px), its name, its count, its track and its share of the first step. The lowest conversion takes the coral down triangle; the sentence naming it is in the screen-reader text.
- **Dense:** when the steps do not fit the cell, the lines between steps fold away and each step's conversion moves onto its own line, before its count, in mono small muted (coral with the down triangle for the lowest), under a one-line header naming the three figure columns ("من السابقة", "العدد", "من الأولى"), so every step, the last included, stays in view. In a cell under 320px the dense layout drops the count column (it stays in the title, the screen-reader text and the CSV) so the step names keep their room. Each track sits 2px under its own line and 12px above the next step, so a bar is never nearer the next step's name than its own. Only past that does the list scroll.
- **Order:** steps keep the query's order, and the first is 100%. A later step larger than the one before shows its conversion above 100% as it is.
- **Phone:** a 1-row funnel on the phone takes 2 rows and draws as rows.

### Card editor
- **Type picker:** 11 tiles in the same 3-column grid of 50px tiles, grouped by row: مؤشر, تقدم, عدّاد (one figure); خطي, مساحة, أعمدة (time); أعمدة أفقية, مركّب, قمع (categories and steps); دائري, جدول. The grid has four rows, the last with two tiles.
- **Columns group, per new type:**
  - *مؤشر:* "يقرأ المؤشر" as a full-width segmented control, "قيمة واحدة | سلسلة زمنية". The series mode adds the date column (a select), the value column (radios), and "الاتجاه الأفضل" ("الارتفاع | الانخفاض") with a line that says what it does to the colours.
  - *تقدم:* the value column; "الهدف" as "رقم ثابت | من عمود", then a number field or a column select; "الاتجاه الأفضل".
  - *عدّاد:* the value column; "المدى" from and to; "النطاقات" as two number fields, "يبدأ «متوسط» من" and "يبدأ «جيد» من"; "الاتجاه الأفضل".
  - *أعمدة أفقية:* the label column; the value columns (checkboxes, up to 5); a line on order and on `previous_` columns.
  - *مركّب:* the x column; one row per value column with "أعمدة | خط"; "الخط على محور ثانٍ" with the reason the editor proposed it.
  - *قمع:* the step column; the value column; a line that the query's order is the funnel's order.
  - Every type keeps the amount checklist where it has amounts.
- **Size hint:** under the size controls, one muted line names the sizes the type suits ("يناسبه: عمودان وصفان"). It never changes the size by itself.
- **Screen-reader text:** a new last group, "لقارئ الشاشة", shows the sentence the card gives assistive technology, written from the result. Admins see what a screen-reader user hears.
- **Number fields** (goal, range, boundaries) are 36px fields on the ground colour, LTR, mono, end-aligned.

### Screen readers
Each card that draws on canvas or SVG carries `role="img"` and one Arabic sentence built from its data; cards drawn in HTML keep their text in the DOM and hide only the bars.
- **KPI series:** "الإيرادات الشهرية: 1,284,500 ريال في ديسمبر، ارتفاع 12.4% عن نوفمبر (1,142,700)، وهو اتجاه جيد. السلسلة 12 فترة من يناير إلى ديسمبر."
- **Progress:** "مبيعات ديسمبر مقابل الهدف: 431,200 من هدف 500,000، أي 86.2%." It adds "تجاوز الهدف" past the goal.
- **Gauge:** "رضا العملاء: 84 على مدى من 0 إلى 100، في نطاق جيد (80 إلى 100)." It adds "القيمة فوق الحد الأعلى" when it is.
- **Horizontal bars:** a list (`ul`) of label and value; the list's label is "أعمدة أفقية: …، 8 فئات وسلسلتان، ديسمبر ونوفمبر. الأعلى الرياض 3,120، والأدنى تبوك 210."
- **Bars with a line:** "رسم مركّب: الإيرادات أعمدة ومعدل التحويل خط على محور ثانٍ، 30 يوماً من 7 نوفمبر إلى 6 ديسمبر. أعلى الإيرادات 49,000 في 2 ديسمبر."
- **Funnel:** an ordered list (`ol`) of steps; the list's label is "قمع من 5 مراحل: زيارة المتجر 48,200، وينتهي بإتمام الشراء 1,930، أي 4.0% من الأولى. أكبر انخفاض بعد مشاهدة منتج."

### Four states
Each new type follows the board's four states, with skeletons in its own shape: a 24px figure bar and a 12px line (KPI, progress, with a 12px track for progress); a pulsing `skel` arc (gauge); label and bar rows (horizontal bars); name and track pairs (funnel); a block (bars with a line). KPI, progress and gauge are KPI-like: in a 1-row cell their empty and error states are one short sentence and one button, and they do not take the 290px minimum. The others follow the non-KPI rule.

### Changes to existing sections
- **Bar list:** "The bar list is the drawing of a single bar series with a few categories in the أعمدة type. The أعمدة أفقية type draws ranked or multi-series categories with the rules above."
- **Card editor, نوع العرض:** "a 3 by 4 grid of 50px tiles, 11 types" replaces "a 3 by 2 grid".
- **KPI cell:** add the series mode and the `better` setting.
- **Phone:** a 1-wide KPI, progress or gauge takes one of the two columns; every other new type spans both.

## visual_config and result columns

Suggestions for the manager; the plan decides the names. `visual_config` is read and written through a `serde` struct with `deny_unknown_fields`, so each new field is optional with a default and old cards load unchanged.

### `widgets.chart_type`
The CHECK gains `progress`, `gauge`, `hbar`, `combo`, `funnel`. SQLite cannot alter a CHECK in place, so the migration rebuilds `widgets` in a new migration file. The KPI series mode needs no new type.

### New `visual_config` fields

| Field | Types | Shape | Default |
| --- | --- | --- | --- |
| `kpi_mode` | kpi | `"single"` or `"series"` | `"single"` |
| `better` | kpi, progress, gauge | `"up"` or `"down"` | `"up"` |
| `goal` | progress | `{ "value": "500000" }` or `{ "column": "monthly_target" }` | required for progress |
| `range` | gauge | `{ "min": "0", "max": "100", "cuts": ["60", "80"] }` | required for gauge |
| `lines` | combo | value columns drawn as lines; the rest of `y` are bars | the second `y` column onward |
| `second_axis` | combo | `true` or `false` | `true` when the largest values differ by more than 10 times |

Numbers in `goal` and `range` are text, as DECIMAL is, so a goal keeps its digits. Saving rejects `cuts` that are not strictly between `min` and `max` and in order, an empty `lines`, and `lines` equal to all of `y`.

### Result columns each type reads

| Type | `x` | `y` | Rows |
| --- | --- | --- | --- |
| KPI series | a DATE, DATETIME or month text column | one numeric column | sorted by `x` ascending in the browser; the last row against the one before |
| Progress | none | one numeric column | the first row; `goal.column` from the same row |
| Gauge | none | one numeric column | the first row |
| Horizontal bars | the label column | 1 to 5 numeric columns | as returned |
| Bars with a line | time or category | 2 to 5 numeric columns, at least one bar and one line | as returned |
| Funnel | the step column | one numeric column | as returned; the first value must be above 0 |

### New card problems (Arabic, shown in the card and the editor)
- `kpi_series_columns`: "المؤشر بسلسلة زمنية يحتاج عمود تاريخ وعمود قيمة واحداً."
- `kpi_series_short`: no problem; one row shows the figure without a change.
- `progress_goal`: "هدف شريط التقدم يجب أن يكون أكبر من صفر."
- `gauge_range`: "حدود النطاقات يجب أن تقع بين بداية المدى ونهايته، بالترتيب."
- `combo_kinds`: "المركّب يحتاج سلسلة أعمدة وسلسلة خط على الأقل."
- `funnel_first_zero`: "المرحلة الأولى في القمع صفر، فلا تُحسب نسب المراحل."

They are browser-side checks with Arabic sentences, not server error codes, so `check-rules` needs no new `errors.<code>` line. Each sentence goes into `ar.json`.

### No new library
Chart.js draws the bars with a line (a bar dataset and a line dataset with `yAxisID`). The KPI line and the gauge are SVG, and the progress bar, horizontal bars and funnel are HTML and CSS, as the bar list is.

## What the import tool carries over

The Metabase setting keys below are the ones Metabase documents for these visualizations. The import track should confirm each key against the export before mapping; this track did not read the export.

| Metabase `display` | Settings read | Mijhar |
| --- | --- | --- |
| `smartscalar` | the time breakout to `x`, the metric to `y`; `scalar.switch_positive_negative` to `better: "down"` | `kpi`, `kpi_mode: "series"` |
| `scalar` | the first column | `kpi`, `kpi_mode: "single"` |
| `row` | `graph.dimensions` to `x`, `graph.metrics` to `y` | `hbar` |
| `combo` | `graph.dimensions`, `graph.metrics`; each `series_settings.<col>.display` of `line` or `area` into `lines`; any `series_settings.<col>.axis` of `right`, or `graph.y_axis.auto_split`, to `second_axis: true` | `combo` |
| `funnel` | `funnel.dimension` to `x`, `funnel.metric` to `y` | `funnel` |
| `gauge` | `gauge.segments` (min, max, colour, label) | `gauge`: `range.min` from the first segment, `range.max` from the last, `cuts` from the inner boundaries |
| `progress` | `progress.goal` | `progress`, `goal.value` |

What is not carried over, with the import report naming each card:
- **Trend comparisons other than the previous period** (a custom value, another column, "periods ago") and a second or third comparison: the card keeps the previous period, and the report lists it.
- **Gauge segments other than three:** two segments become the low and high bands with "متوسط" empty; four or more keep the first and last inner boundaries. Segment colours and labels are not kept; the bands take Mijhar's three names and colours.
- **Colours set in Metabase** (`progress.color`, series colours): Mijhar's palette applies.
- **Funnel step order changed in Metabase settings:** the query's order applies.
- **Stacked rows or combo bars:** drawn grouped; stacking is not in this proposal.

## Open questions for the owner
1. **The partial period.** A trend over months compares this month so far with all of last month, so early in a month it shows a fall. Metabase does the same. Should the KPI series offer "تجاهل الفترة الحالية غير المكتملة"?
2. **The bar list inside "أعمدة".** With "أعمدة أفقية" added, should "أعمدة" always draw vertical columns, and the bar list move into "أعمدة أفقية" only? This proposal keeps today's behaviour so no saved card changes.
3. **The gauge's direction.** The proposal fills clockwise, from the left, like a physical dial, while the progress bar and horizontal bars grow from the right. Is a right-to-left gauge preferred?
4. **Three bands only.** Metabase allows any number of gauge segments with free colours. Three fixed bands keep the colours meaningful; should more be allowed?
5. **Stacked bars** in "أعمدة أفقية" and "مركّب" are not in this proposal. Needed?
