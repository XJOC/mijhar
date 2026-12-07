---
version: 1
slug: "frontend-src-features-editor"
primary_target: "frontend/src/features/editor"
related_targets: []
---

# Surface brief: card editor

Scope: the card (widget) editor, new and existing cards, desktop and phone. Mode: Operate. Lives inside the dashboard world (see the dashboards brief and DESIGN.md).
Audience: analysts and admins who write read-only SQL. New cards and edits to existing ones are equally common (owner).
Task: write or adjust the query, run it, choose type, axes, amount columns and size, check the card as it will sit on its board, save.
Phone (owner): light edits only (title, type, axes, size, preview filter values, preview); the SQL is readable and editable but not the focus.
Constraints: PRODUCT.md (RTL, read-only, tabular figures, four states). API fields only: title, sql_query, chart_type, visual_config {x, y, money}, width 1 to 4, height 1 to 3. The preview returns columns and rows, no execution time and no column types.

## Direction contract

THESIS: A workbench, not a form. Settings stand still in one column, while the SQL and the card at its true board proportion share the main area, so every change shows where it will live. It refuses the long single-column form where settings, SQL, and preview scroll past one another.

OWN-WORLD: The dashboard's graphite console unchanged: panels on the ground, 1px seams, no shadows, one cyan working accent, Alyamama for Arabic with Plex Latin, JetBrains Mono for SQL, column names, and figures. Chart types are a 3 by 2 grid of drawn icon tiles; width and height are segmented controls.

STORY: The analyst edits the SQL and presses Run (Ctrl or Cmd and Enter). The result fills the axis lists. They pick a type, axes, amounts, and size, and see the card beside its real neighbour on the board. Then they save. One primary button at a time: Run while the SQL is newer than the last run, Save once the preview is current.

FIRST VIEWPORT: Top bar. Header row: breadcrumb to the dashboard, the card title as an inline-editable headline, the unsaved-changes note, Cancel, Save. Below: a 320px settings column at inline-start (type tiles, x axis, value and amount checklists, width and height, preview filter values). Main: the SQL editor with its run bar (last run time, row count), then tabs البطاقة and الصفوف, then the card in a ghost row of its dashboard.

FORM: grounded structure 1 of 6 (workbench), dealt and chosen by the owner, seed:9619f22aee902d81

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
