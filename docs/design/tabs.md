# Dashboard tabs, text and heading cards: proposed rules

> Proposal, not a decision. The design session moves the rules below into `DESIGN.md` once the owner accepts `docs/design/tabs-comp.html`, and the manager moves the data, API and import needs into `PROJECT_PLAN.md`. Nothing here is built yet.

Why: 7 of the 14 Metabase dashboards the team uses are split into tabs (30 tabs in all), and those dashboards hold 77 text and heading cards. Without both, an imported dashboard becomes one long list and loses its section titles.

Assumed before `parity-census` reports: the text card allows paragraphs, bold, italic, links, bulleted and numbered lists, and headings. The census may narrow or widen this set.

## Rules for DESIGN.md

The text below is written for the Components section of `DESIGN.md`, after "Data table". The reference is `docs/design/tabs-comp.html`.

### Dashboard tabs
A dashboard is either one board, as today, or a set of two or more named tabs. Each tab is a board of its own. Filters belong to the whole dashboard, never to a tab.

- **Place:** the tab strip sits between the filter bar and the board: 14px below the filters, with the board 14px below the strip. It is the board's top edge, so the filters visibly scope every tab under them.
- **No tabs, no strip:** a dashboard with no tabs shows no strip and no empty space for one. A dashboard is never left with a single tab: deleting the second-to-last tab returns it to an untabbed board.
- **Strip:** a 40px row with a seam bottom rule across the main column. Tabs are text buttons with 22px between them, in 14px muted text; hover turns ink. The open tab is ink at weight 500, with a 2px accent underline that sits on the seam. The underline slides to a newly opened tab over 200ms with the standard ease, and reduced motion snaps it.
- **Long names:** a tab name stays on one line, up to 26ch, then ends in an ellipsis; the full name is its `title` and appears whole in the all-tabs menu. The strip never wraps to a second row.
- **Overflow:** when the names do not fit, the strip scrolls sideways (scrollbar hidden) and fades 44px at each edge that has more tabs (a `mask-image`, not a colour). A 32px "كل التبويبات" button with the tab count in mono pins to the inline-end of the strip. It opens a menu on the raised panel (strong-seam border, 6px radius, up to 340px wide) listing every tab in full, one 40px row each, the open one marked with a check in accent text. Opening a tab scrolls it to the centre of the strip.
- **URL:** the open tab is written into the address as `?tab=<id>`, beside the filter values, so "نسخ الرابط مع الفلاتر" shares the tab too. After copying, the title row says "نُسخ الرابط: يفتح «<tab>» بالفلاتر نفسها" in up green for 4 seconds. A link to a tab that no longer exists opens the first tab, with a one-line notice under the strip: "التبويب في الرابط لم يعد في هذه اللوحة، فعُرض التبويب الأول." (panel, strong-seam border, an info icon in accent text, a close button).
- **Running:** a tab's cards run when the tab first opens, never before. While they run, each query card shows its own skeleton; text and heading cards arrive with the dashboard and render at once. A tab opened again shows the results it already has. Changing a filter reruns the open tab only; the other tabs rerun when they are next opened. The title row's refresh button refreshes the open tab (`aria-label` "تحديث بطاقات هذا التبويب"), and the freshness line in the filter bar describes the open tab.
- **Keyboard:** the strip is a `tablist`. Arrow keys move focus between tabs (in RTL, ArrowLeft goes toward inline-end), Home and End jump to the ends, and Enter or Space opens the focused tab. Activation is manual, so arrowing past a tab never runs its queries.
- **Phone (760px and below):** the strip sticks under the 52px top bar on the ground colour and bleeds to the screen edges. Tabs are 44px tall in 15px text, names end in an ellipsis at 22ch, and "كل التبويبات" shows only its count and chevron.
- **States:**
  - *Empty tab:* a 290px panel with a seam border: "لا بطاقات في هذا التبويب بعد" and a line that says where the cards are. An admin also gets "إضافة إلى «<tab>»", which opens the dashboard editor on that tab. The refresh button and freshness line are hidden.
  - *Text-only tab:* no skeletons, no freshness line, and no refresh button, because nothing runs.
  - *Dashboard loading:* skeleton bars for the breadcrumb, title, description, two filters, four tab names on the strip's seam, and the board's cells.
  - *Dashboard error:* the breadcrumb stays; a 290px panel says "تعذّر تحميل اللوحة" with the cause in one sentence and "إعادة المحاولة". No strip is drawn, because the tabs are unknown.

### Heading card
A heading names a section of a tab's board.

- **Shape:** it is not a cell. The board breaks at a heading: the cards before it close one board segment, the heading sits on the ground, and the cards after it open a new segment with its own seam frame and 6px radius. This holds for both the seamed and the spaced board.
- **Type:** Title (600, 16px, 1.45, balanced wrapping) in ink. 26px above it (22px on phones), 10px below; 4px above when it opens the tab.
- **Size:** always the full width of the board and one line of its own. It has no width or height setting.
- **No tools:** no edit, refresh, CSV, freshness, or run time. An admin edits it from the dashboard editor.
- **Text:** plain, one line, up to 120 characters, no formatting.

### Text card
A text card is a note on the board: how a figure is counted, where the data comes from.

- **Shape:** a board cell like any other: panel, seam, and on the spaced board its own border and radius. Width 1 to 4 and height 1 to 3 rows, as for query cards. Padding 14px top, 16px elsewhere. It has no card title or header.
- **Type:** body (15px, 1.7) in ink-2, measure up to 68ch. Bold is weight 600 in ink. Italic is the face's italic. Headings inside the text are 16px 600 (`###`) or 14px 600 (`####`) in ink, 14px above and 8px below. Paragraphs are 8px apart. Lists indent 1.3em at inline-start, with muted markers; numbered markers in mono. Links use the accent text with the standard underline offset and open in a new tab.
- **Overflow:** text longer than the cell scrolls inside it, as other content does. On phones a text card takes the height of its text, so nothing scrolls inside it.
- **Tools:** none of the query tools (no refresh, CSV, or run time). An admin sees one "تعديل النص" action that fades in on hover or focus, at the cell's top inline-end corner. On phones it is hidden; the dashboard editor is the way in.
- **States:** a text card has no loading, empty, or error state: its text comes with the dashboard.

### Allowed formatting (no library)
The author writes plain text with a small set of marks, and the board renders it with a small parser that lives in one frontend module. Every other mark is shown as typed. HTML is escaped, never rendered.

| Written | Shown |
| --- | --- |
| a blank line | a new paragraph |
| `**text**` | bold |
| `*text*` | italic |
| `[text](https://…)` | a link; only `https://` and `http://` targets become links |
| `- ` or `* ` at line start | bulleted list item |
| `1. ` at line start | numbered list item |
| `### ` (or `#`, `##`) at line start | heading inside the text |
| `#### ` at line start | smaller heading inside the text |

The same marks are the storage format, so an imported Metabase card keeps its text as written.

### Dashboard editor: tabs and cards
The dashboard editor (`/admin/dashboards/:id`) keeps its sections. Its cards section becomes "التبويبات والبطاقات".

- **Untabbed dashboard:** a panel row says "اللوحة بلا تبويبات." with a secondary "تقسيم إلى تبويبات". Splitting puts every current card into a first tab named "عام" and adds an empty second tab, then opens the first name for editing.
- **Strip:** the same strip as the board, in edit form. Each tab is a 40px button with its name; the open tab shows a 26px "⋯" button beside its name (other tabs show it on hover or focus). After the last tab, a ghost "تبويب جديد" button adds a tab at the end, opens it, and puts its name into edit.
- **Rename:** double-click a name, or "إعادة التسمية" in its menu. The name becomes a 30px input with an accent border on the ground. Enter saves and Esc cancels. Names are 1 to 60 characters and unique within the dashboard. An empty or taken name keeps the field open with the reason in coral under the strip. Leaving the field with an invalid name keeps the old name and says so.
- **Order:** drag a tab along the strip; the tab under the pointer takes the accent wash and inset accent ring as the drop target. The menu also has "نقل قبل «<tab>»" and "نقل بعد «<tab>»", so order changes without dragging (WCAG 2.5.7).
- **Delete:** "حذف التبويب" in the menu, in coral, below a seam. It opens an inline panel under the strip (strong-seam border, panel): "حذف تبويب «<tab>»؟" and the card count in words. When the tab has cards, the admin chooses "انقلها إلى تبويب" with a select of the other tabs (the default), or "احذفها معه نهائياً". Moved cards join the end of the chosen tab at their own sizes. When only one tab would remain, a warn line says the dashboard returns to an untabbed board. The panel ends with the danger "حذف التبويب" and "إلغاء".
- **Card list:** below the strip, "بطاقات «<tab>»" with its count in mono, and the region's one primary action, "إضافة إلى هذا التبويب", which opens a menu: "بطاقة استعلام" (the card editor), "نص", and "عنوان" (the text editor). Each row (60px) has the type icon, the title (a text card shows its first line), and a muted line with the type and size in words ("مؤشر، عمود واحد وصف واحد"). At inline-end: a 36px "التبويب" select that moves the card, and a delete icon button.
- **Move a card:** choosing another tab in the row's select moves the card to the end of that tab, fades the row out over 160ms, and says "نُقلت «<card>» إلى آخر «<tab>»." The card editor gains the same "التبويب" select in its settings column, above "الحجم في اللوحة".
- **Saving:** every tab change saves at once, as card rows do today. A status line under the strip names what was saved, in up green; failures name the cause in coral.
- **Phone:** the strip scrolls and fades as on the board, and "تبويب جديد" becomes a 32px plus button with its `aria-label`. Each card row stacks: icon, title and delete on the first line, then the full-width "التبويب" select.

### Text editor
Text and heading cards have their own editor (`/admin/dashboards/:id/text/new` and `/admin/widgets/:id`). It is the card editor's workbench without a project, SQL, or run. Text and headings need neither, so nothing on this screen runs a query.

- **Focus and header:** as in the card editor: no tree above 760px, a breadcrumb back to the dashboard editor, and a headline naming the task ("بطاقة نص جديدة", "تعديل بطاقة عنوان"). At inline-end: the note, "إلغاء", and "حفظ البطاقة", primary only when there is an unsaved change. Save is disabled while the text is empty, and the note says why.
- **Settings column** (320px, 280px at 1240px and below):
  - *النوع:* "نص | عنوان" as a full-width segmented control, for a new card only.
  - *التبويب:* the tab select, when the dashboard has tabs.
  - *الحجم في اللوحة:* width 1 to 4 and height صغير/متوسط/كبير for text. For a heading, one line: it spans the board in a line of its own.
  - *التنسيق المسموح:* the marks above as a two-column list, each mark in mono beside its rendered result. A heading has no formatting.
- **Writing:** the label "النص", then a toolbar of 30px icon buttons on the ground (heading inside text | bold, italic, link | bulleted list, numbered list). Each wraps the selection or prefixes the selected lines with its mark. Below is a textarea in 15px body text at 1.7 on the ground, `dir="auto"`. It starts at 232px, grows with its text up to 520px, then scrolls, so no resize grip is drawn. The foot line says the text is stored as written, and gives the length in mono ("199 / 5,000"). A link whose target is not `http` or `https` turns the foot line coral with the rule. A heading is a 48px single-line input at 16px 600, up to 120 characters.
- **Preview:** under the writing area, live on every keystroke. A line names the place ("في «نظرة عامة»: عمود واحد من 4 وصفان، بجانب الإيرادات اليومية."), then the card renders at its true board proportion beside dimmed ghost cells of its row, as in the card editor. A heading previews between two ghost segments. When the text is taller than its card, the line turns warn and says the card will scroll, and suggests a taller height or a shorter text.
- **Phone:** one column: writing, preview, then settings. Cancel, Save, and the note sit in the sticky bottom bar. The preview line adds that on phones the card takes the screen's width and the text's full height.

### Changes to existing sections
- **Colors, Console Cyan:** the "active-tab underline" already listed there now also covers the dashboard tab strip.
- **Layout:** a tab's board follows every board rule (4 columns, 174px rows, seamed or spaced). A heading splits the board into segments; each segment is its own board. On the seamed board, empty cells inside a segment render as blank panel cells, so the seam grid stays whole (as `docs/design/arrange.md` proposes).
- **Card states:** "Every card renders four states" gains: except text and heading cards, which carry no query.
- **Arrange mode** (`docs/design/arrange.md`): arrangement is per tab. The strip stays above the board in arrange mode and switches tabs; a heading is a full-width block of one short row on the map. Moving a card between tabs stays in the dashboard editor and the card editor.

## Data, API, and import needs

For the manager to place in `PROJECT_PLAN.md`. These are suggestions; the plan decides the names.

### SQLite
- New table `dashboard_tabs`: `id INTEGER PRIMARY KEY`, `dashboard_id INTEGER NOT NULL REFERENCES dashboards(id) ON DELETE CASCADE`, `name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 60)`, `position INTEGER NOT NULL`, `UNIQUE (dashboard_id, name)`, `UNIQUE (dashboard_id, position)`. In a new migration file.
- `widgets.tab_id INTEGER NULL REFERENCES dashboard_tabs(id)`. Rule kept by the store in one place: a dashboard with no tabs has every `tab_id` NULL, and a dashboard with tabs has none NULL and at least two tabs.
- `widgets.chart_type` gains `text` and `heading` in its CHECK. For both, `sql_query` and the project are NULL and `visual_config_json` is `{}`.
- New column `widgets.body TEXT NULL`, with `CHECK ((chart_type IN ('text','heading')) = (body IS NOT NULL))`, `CHECK (chart_type <> 'text' OR length(body) <= 5000)`, `CHECK (chart_type <> 'heading' OR (length(body) <= 120 AND instr(body, char(10)) = 0))`, and `CHECK (chart_type <> 'heading' OR width = 4)`.
- A heading's `height` is stored as 1 and ignored by the board, which draws headings outside the grid.
- If arrange mode's `grid_row` and `grid_col` land first, they count within the card's tab.

### API
- `GET /dashboards/:id` gains `tabs: [{ id, name, position }]` (empty when untabbed). Each widget gains `tab_id` (null when untabbed), and text and heading widgets carry `body` and no `sql_query`. Viewers get the bodies too.
- The client runs only the open tab's query widgets. The run endpoint does not change, and refuses a text or heading widget with `422 invalid_input`.
- New admin endpoints:
  - `POST /admin/dashboards/:id/tabs` `{ name }`: adds a tab at the end. On an untabbed dashboard it takes `{ name, first_name }` and creates two tabs, moving every card into the first, in one transaction.
  - `PUT /admin/tabs/:id` `{ name, position }`: rename and reorder. Reordering renumbers the dashboard's positions in one transaction.
  - `DELETE /admin/tabs/:id?move_to=<tab_id>`: deletes the tab. With `move_to`, its cards join the end of that tab; without it, they are deleted with it. Deleting down to one tab clears every `tab_id` and removes the last tab, in one transaction.
- `POST /admin/widgets` and `PUT /admin/widgets/:id` accept `tab_id`, and accept `chart_type` `text` or `heading` with `body`, width and height, and no SQL or project. A card moved to another tab goes to the end of it.
- New error codes, each with its `ar.json` line:
  - `tab_name_taken`: "في اللوحة تبويب آخر بهذا الاسم. اختر اسماً غيره."
  - `tab_name_empty`: "اكتب اسماً للتبويب."
  - `tab_not_found`: "التبويب لم يعد في هذه اللوحة. حدّث الصفحة."
- URL: `?tab=<id>` beside the filter parameters. An unknown id opens the first tab and shows the notice; the frontend decides this from `tabs`, with no server call.

### Metabase import (`tools/metabase-import`)
- Read `tabs` (`id`, `name`, `position`) into `dashboard_tabs`, and each dashcard's `dashboard_tab_id` into `tab_id`. A Metabase dashboard with exactly one tab imports untabbed.
- Virtual cards (`card_id` null) with `visualization_settings.virtual_card.display`:
  - `heading`: a heading card from `visualization_settings.text`, widened to 4 columns on its own line. A narrower heading is widened, and the report says so.
  - `text`: a text card from `visualization_settings.text`, keeping its width and height (Metabase's 24-column grid mapped as for other cards).
  - `link` and `action`: still reported as not imported, as today.
- Text outside the allowed marks (images, tables, code blocks, raw HTML) is imported as written and listed in the report per dashboard, so an admin can rewrite it.
- Text that uses a filter value (`{{state}}` in Metabase text cards) is imported as written and listed in the report. It shows the braces literally until filter values in text are designed. It is not the SQL filter syntax, but the Editor-Only SQL Rule still applies: the report names these cards so an admin rewrites them.
- The report line "بطاقات بلا سؤال (نص أو عنوان أو رابط) لم تُنقل: N" becomes counts of imported text and heading cards plus the ones left out.

### Libraries
None. The parser for the allowed marks is a few dozen lines in one frontend module, with tests for every mark, escaped HTML, and refused link targets. Section 3 of the plan gains nothing.

## Open questions
1. Does a filter value inside a text card (`{{state}}`) need to work? Metabase allows it. The proposal imports the text as written and reports it.
2. Can a heading be narrower than the board, as in Metabase? The proposal makes every heading full width, so a board segment always closes cleanly.
3. Duplicating a tab (Metabase and Looker offer it) is left out. Is it needed for the 30 imported tabs?
4. The allowed formatting set waits for `parity-census`: if imported texts lean on images or tables, the set or the report changes.
5. Should the tree show a dashboard's tabs under its name? The proposal keeps the tree to dashboards; tabs live on the board.
