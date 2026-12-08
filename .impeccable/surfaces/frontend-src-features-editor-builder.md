---
version: 1
slug: "frontend-src-features-editor-builder"
primary_target: "frontend/src/features/editor/builder"
related_targets: ["frontend/src/features/explorer"]
---

# Surface brief: question builder

Scope: the question builder inside the card editor, new and existing cards, desktop and phone, plus its entry from the table explorer. Mode: Operate. Lives inside the card editor (see the editor brief and DESIGN.md); the editor's workbench is kept.
Audience: staff who do not know SQL and developers, both building questions (owner: "the same as Metabase"; 122 of 298 Metabase questions were built without SQL). Today only admins edit cards.
Task: pick a table, join related tables, add conditions (some tied to dashboard filters), summarise with a breakdown by a column or a date bucket, sort, limit, and see the card at its board size; or move to the SQL text at any time.
Owner answers: none asked; this track ran as a subagent with no chat access. Layout chosen by the designer, as the track asks.
Designer's pick: dealt structure three (the settings column carries the question as steps, under a "السؤال / العرض" switch), with the column picker from the dealt lead (related tables reached through their foreign key inside the picker). The dealt sentence structure is not used: with two joins and three conditions it outgrows one readable line.
Constraints: PRODUCT.md (RTL, read-only, four states, raw identifiers in mono). The browser generates MySQL text that passes the guard, the template, and the limits like any query; the server run path does not change. Scope stops at one summary stage: no question on a question, no intermediate language, MySQL and MariaDB only.

## Direction contract

THESIS: The question is the card's settings. The four steps stand still in the editor's start column where type and size already live, and the generated SQL and the card at its board size share the main area, so every pill shows its SQL lines and its effect at once. It refuses the separate full-screen notebook that hides the card until "visualize".

OWN-WORLD: The editor's graphite console unchanged: panels on the ground, 1px seams, no shadows, one cyan accent for the selected option, focus, the primary action, and the pill-to-SQL link. Steps are seam-ruled groups with 13px ink-2 headings. Each choice is a 32px pill on the ground: raw table and column names in JetBrains Mono LTR, Arabic joining words muted. Pickers are panel popovers with a strong seam; bottom sheets on phones.

STORY: A sales lead with no SQL opens a new card. It starts in the builder. They pick orders; the picker offers customers "through customer_id" and one click joins it. They keep completed orders, tie the city to the dashboard filter, sum total by month of created_at. The preview reruns itself, the line chart is suggested, and they save. A developer opens the same card, reads the SQL, presses "تحرير SQL", accepts the detach warning, and edits the text.

FIRST VIEWPORT: Top bar. Header: breadcrumb, the card title, note, Cancel, Save. A 320px start column: the segmented "السؤال / العرض", then the steps البيانات (table pill, join row with its sentence), الشروط, التلخيص (احسب, حسب), الترتيب والحد. Main: the read-only generated SQL with "تحرير SQL" and the run meta, then the tabs البطاقة and الصفوف and the card in its ghost row. Signature move: hovering or focusing a pill washes its lines in the SQL with the accent wash, and a changed pill washes its new lines once.

FORM: grounded structure, position 3 of my 7 (dealt 4, 2, 3), with the foreign-key column picker of the dealt lead, seed:e3cb10313da86bff

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
