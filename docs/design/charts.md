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

### Pie total
The pie is a ring with the sum of its drawn slices in the hole (HTML overlay, the column's number format, "الإجمالي" under it); a narrow card keeps only the ring. See DESIGN.md, Pie ring.

### Pie names
The slice names sit on the ring's left with each share of the total (one decimal) when the card is 2 columns by 2 rows or larger, under the ring in a 1 by 3 card, and are hidden in a card one row tall; 1 by 2 shows them only on a phone. Decided from the card's board size, no resize observer. See DESIGN.md, Pie ring.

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

## KPI over a time series
See `DESIGN.md`, "KPI over a time series": the value box stands in the top layer, and a finger's press marks a point until a press elsewhere or a scroll.

## Bars with a line
See `DESIGN.md`, "Bars with a line": axes are as wide as their widest label, the periods are named as in "Plots that write their own values", «المحور الأيمن» leaves the legend on cards up to 300px, and on paper the legend says the line's side and unit.
