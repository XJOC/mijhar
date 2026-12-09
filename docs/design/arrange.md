# Arrange mode: proposed rules

> Proposal, not a decision. The design session moves the rules below into `DESIGN.md` after the owner approves `docs/design/arrange-comp.html`, and the manager moves the data and API needs into `PROJECT_PLAN.md`. Nothing here is built in v1.

Owner decisions this proposal rests on (design-arrange track, 2026-12-07):
- Cards are placed freely by column and row. Gaps are allowed. This replaces the order-only `position`.
- The phone arranges without drag, and can change both order and size. A map shows the desktop board.
- Width and height stay in the card editor as well. The editor and arrange mode write the same values.
- Desktop: the map beside the live board, plus a "البيانات | المخطط" switch. Phone: the pinned map and the card list.

## Rules for DESIGN.md

The text below is written for the Components section of `DESIGN.md`, after "Card editor".

### Arrange mode
An admin arranges a dashboard's cards on the board itself. The board is the same 4-column grid with 174px rows. Arrange mode lets the admin choose each card's column and row, its width (1 to 4 columns) and its height (1 to 3 rows). The approved reference is `docs/design/arrange-comp.html`.

- **Entry:** "ترتيب البطاقات" in the dashboard's "…" menu, for admins only, until arrange joins the dashboard's edit mode (`navigation.md`, title-row order). It stays enabled on an empty dashboard, where the mode explains how to add a card.
- **Focus:** as in the card editor, the tree column leaves the screen above 760px, and the filter bar is hidden. The board keeps the data of the current filters. Next to the title, a muted 13px "ترتيب البطاقات" names the mode.
- **Header:** at inline-end the change note ("تغييران غير محفوظين"), "إلغاء", and "حفظ الترتيب". "حفظ الترتيب" is primary only when there is at least one change. Otherwise it is disabled and the note reads "لا تغييرات بعد". The note counts the cards whose place or size changed.
- **Toolbar** (where the filter bar was): a segmented "البيانات | المخطط" switch and a secondary "تراجع" button (⌘Z or Ctrl Z). At inline-end, a muted hint: "اسحب البطاقة، أو اخترها ثم اختر خانة فارغة. الحجم من زاويتها." The hint is hidden at 1240px and below.
- **Cards in arrange mode:**
  - Every card shows a 6-dot grip at the start of its title and a resize corner at block-end inline-end. The corner is a 10px L of two 2px strokes in a 26px hit area, with a `nesw-resize` cursor.
  - Card tools ("تعديل البطاقة", refresh, CSV) are hidden.
  - The whole card is the drag handle (`cursor: grab`).
  - A selected card takes the inset accent ring. On the spaced board it takes the accent border. Selection exists only in this mode: view mode selects no card (PROJECT_PLAN 2.12). Its grip and corner turn accent-text.
- **Empty cells:** every free cell renders as a slot: a cell at 40% panel over the ground with a dashed outline inset 6px in `prev`, the quiet grey that keeps 3:1 for meaningful graphics, because a slot is a click and tap target. On the spaced board the slot outline fills the cell and takes the 6px radius. The board always shows one extra empty row below the last card, so a card can be dropped at the end. While a card is selected, hovering a slot turns its outline to the accent with an 8% accent wash.
- **Drag:** a press that moves more than 4px starts a drag.
  - A copy of the card follows the pointer: an accent 1px border, 6px radius, panel fill, 92% opacity, and no shadow. A chip at its block-end inline-start names the landing place ("العمود 1، الصف 2") in 12px, with an accent border on the raised panel.
  - The card's own cell becomes the landing footprint: a 12% accent wash, the inset accent ring, and its content at 18%.
  - The target is the cell under the centre of the card's first cell, so a card moves once the pointer passes half a cell.
  - The board previews the result while dragging: covered cards glide to their new cells over 200ms (FLIP on `transform`), and the footprint snaps.
  - Esc cancels. Releasing commits.
- **Resize:** dragging the corner snaps to whole columns and rows, toward inline-end and block-end. A mono readout ("2 × 2", LTR, raised panel, strong-seam border) sits beside the corner while resizing. Width stops at the board's inline-end edge.
- **Placement rule:** when a moved or resized card covers others, each covered card, in reading order, first looks for room in its own rows, nearest column first. This is how two cards swap places. When there is no room, it drops to the row below the card that covered it, and the cards it then covers do the same. A row with no card folds away when the change lands, never during a drag. Partial gaps stay: they are the admin's choice.
- **Two-click path** (WCAG 2.5.7): a click selects a card. A click on an empty slot, on the board or on the map, moves the selected card there. Its start column is pulled back when the card would pass the inline-end edge. The width and height controls in the end column resize it.
- **Keyboard:**
  - In arrange mode every card is a tab stop, in reading order, with `aria-roledescription="بطاقة قابلة للنقل"` and a label that names its column, row, width, and height.
  - Space or Enter picks the card up: a 2px inset accent ring and a 7% accent wash.
  - While a card is picked up, arrows move it one cell and Shift with the arrows resizes it. In RTL, ArrowRight moves toward inline-start.
  - Space or Enter drops the card. Esc returns it to where it was picked up.
  - A full-width card ignores sideways arrows and says why.
  - Every change is announced in an assertive live region.
  - The focus outline inside the board is offset -3px, because cells touch.
- **End column, "خريطة اللوحة"** (360px; 300px at 1240px and below), on the panel:
  - **Map:** the whole board at 40px rows with 3px gaps. Column numbers 1 to 4 sit above it and row numbers at inline-start, in 12px mono muted. Each card is a block with a 4px radius, raised panel, and strong-seam border. It holds the card's own title in 12px at 1.2 line height. The title wraps between words, up to two lines per row of the card's height, and is never cut inside a word, so no short-title field is needed. The selected block takes the accent wash and inset ring. Free cells take the same dashed `prev` outline as the board's slots. Blocks drag like cards, and a click on a free cell places the selected card. The header line gives the size with Arabic number agreement: "4 أعمدة وصف واحد", "وصفان", "و5 صفوف", "و12 صفاً".
  - **Selected card:** its title, type, and place ("العمود 1، الصف 2"), width 1 to 4 and height صغير/متوسط/كبير as segmented controls on the ground colour, a line for a full-width card, and the phone line ("على الجوال: بعرض الشاشة، الخامسة من 7").
  - **Keys:** a two-column list of the keys above.
- **Blueprint view ("المخطط"):** the same board and the same interactions. Each card shows only its grip and title, its type glyph and name, a faint strong-seam silhouette of its kind, and its size in 13px mono ("3 × 2", LTR). Cells sit at 85% panel over the ground. Column numbers run above the board and row numbers at inline-start, both 12px mono muted with a seam rule. The view is for reading every size at once on a dashboard whose data is slow or tall.
- **Save:**
  - Saving disables both buttons and the note reads "جارٍ حفظ الترتيب".
  - Success leaves arrange mode and shows a green "حُفظ الترتيب" note in the title row for 4 seconds.
  - Failure keeps the mode and every change, and shows a banner under the toolbar: the cause in one Arabic sentence and "إعادة المحاولة", with no machine code (`DESIGN.md`, the Editor-Only SQL Rule). The banner has a 1px coral border at 55%, an 8% coral wash, and a coral alert icon.
  - A conflict (`layout_stale`) offers "عرض ترتيبه" and "حفظ ترتيبي بدلاً منه".
- **Cancel:** "إلغاء" leaves the mode and discards every change. Undo history lives only inside the mode.
- **Phone (760px and below):** no drag.
  - The page shows the title, a one-line hint ("المس بطاقة، ثم المس خانة في الخريطة لتنقلها إليها."), and the map. The map is pinned under the top bar on the panel. It drops the row ruler, uses 36px rows, and scrolls inside itself past 38vh.
  - Below the map is the card list in phone reading order. Each row is 54px or taller and holds the type glyph, the title, and the desktop size in mono.
  - Tapping a row selects it. Under it appear the hint, width and height as full segmented controls (32px options), and the phone line. A tap on a free map cell moves the card. A tap on a map block selects it.
  - The board shape is no longer chosen here: it is one setting for the organisation in settings › عام (owner decision, `navigation.md`).
  - A sticky bottom bar holds the note, "تراجع" (icon, 40px), "إلغاء", and "حفظ الترتيب".
- **Motion:** displaced cards glide over 200ms with the standard ease. Nothing else animates. Reduced motion turns this off.

### Changes to existing sections
- **Layout:** replace "Card size comes from the editor, never from dragging (dragging is planned for the second release)" with: card place and size come from the editor and from arrange mode. Each card has a column (1 to 4) and a row, a width of 1 to 4 columns, and a height of 1 to 3 rows.
- **Layout, empty cells in view mode:** on the seamed board an empty cell renders as a blank panel cell, so the seam grid stays whole. On the spaced board it renders as nothing.
- **Layout, phone:** the viewer's board on the phone reads the desktop grid row by row, from inline-start. A one-wide KPI takes one of the two columns, and every other card spans both.

## Data and API needs

For the manager to place in `PROJECT_PLAN.md`. These are suggestions. The plan decides the names.

### SQLite
- `widgets.grid_col INTEGER NOT NULL CHECK (grid_col BETWEEN 1 AND 4)` and `widgets.grid_row INTEGER NOT NULL CHECK (grid_row >= 1)`, with `CHECK (grid_col + width - 1 <= 4)`. In a new migration file, as `002_layout.sql` was.
- `widgets.position` ends its role. Reading order is `(grid_row, grid_col)`. Either drop it in the same migration or keep it filled with the reading index. Dropping it is cleaner.
- **Backfill:** existing boards must look the same after the migration. Fill `grid_col` and `grid_row` by replaying the placement the board uses today: CSS grid sparse auto-flow over 4 columns, cards in `position` order, row spans from `height`. SQL alone cannot replay it, so a short Rust step at migration time does it, in one place.
- `dashboards.arrangement_version INTEGER NOT NULL DEFAULT 0`, raised by every arrangement save, for conflict detection.

### API
- `GET /dashboards/:id`: each widget gains `col` and `row`, and the dashboard gains `arrangement_version`. Widgets keep their current order, now sorted by `(row, col)`.
- New `PUT /admin/dashboards/:id/arrangement`, for admins, in one transaction:
  ```jsonc
  { "layout": "seamed", "base_version": 7, "force": false,
    "widgets": [ { "id": 1, "col": 1, "row": 1, "width": 1, "height": 1 } ] }
  // 200: { "arrangement_version": 8 }
  ```
  - `widgets` lists every card of the dashboard exactly once, with no other ids.
  - Bounds: `col` 1 to 4, `col + width - 1 <= 4`, `height` 1 to 3, `row >= 1`.
  - No two cards may cover the same cell.
  - Breaking any of the rules above returns `422 invalid_input`.
  - `base_version` older than the stored one returns `409 layout_stale`, unless `force` is true. The client sends `force` only after the admin chose "حفظ ترتيبي بدلاً منه".
- `POST /admin/widgets`: a new card goes to column 1 of a new row below the last card, so nothing on the board moves.
- `PUT /admin/widgets/:id` from the editor: when the new width or height makes the card cover others, the editor applies the placement rule above to the dashboard's current arrangement. It then saves the resolved placements through the arrangement endpoint, so the rule lives in one frontend module. The server only validates.
- New error code `layout_stale` with its line in `ar.json`: "غيّر مدير آخر ترتيب هذه اللوحة بعد أن بدأت. اختر الترتيب الذي يبقى."

### Libraries
None. Drag, resize, and the map use pointer events and CSS grid. Section 3 of the plan gains nothing.

## Open questions
1. Drop `widgets.position`, or keep it as a derived reading index? The proposal drops it.
2. Should a full-width card's sideways arrows move it nowhere (as proposed), or jump to the row above or below?
3. Is a conflict rare enough that "حفظ ترتيبي بدلاً منه" can stay? The alternative is a plain reload.
