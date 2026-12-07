---
version: 1
slug: "frontend-src-features-admin-querylog"
primary_target: "frontend/src/features/admin/querylog"
related_targets: []
---

# Surface brief: query log

Scope: the admin's query log screen, desktop and phone: what ran on the project databases, what was slow, what failed, who ran it and from where. Mode: Operate. Lives inside the console world (DESIGN.md) and the admin shell of the identity screen.
Audience: the organization's admin. Two visits assumed (owner not asked; recorded as an assumption): a routine check "is anything broken now?", and a complaint ("the revenue card shows an error") traced to a card, a user, or a time.
Task: see at once which cards fail, time out, run slow, or come back cut; narrow by period, status, source, user, project; open a card or a single run to read its detail and jump to the card in the editor or its dashboard.
Data: only what `query_logs` keeps (user, project, card, source, duration, rows, status, error code, time); no SQL text; 90 days. Card names, dashboards, project timeouts, and the card's `updated_at` come from joins.
Assumptions in place of owner questions: default period 7 days; a card is slow when its successful runs average at least half its project's timeout; editor runs never raise attention.
Constraints: PRODUCT.md (RTL, four states, filters in the URL, read-only). No new font or package. Sample data invented and labelled.

Grounded structures, ordered by resonance: 1 problems strip over the log; 2 card ledger with a per-run toggle; 3 status timeline over the log; 4 faceted log explorer; 5 project health board; 6 triage queue; 7 list and detail split. Dealt: 6 (lead), 3, 1. Chosen: 6. The timeline says when but not which card, and 168 hourly bars do not read on a 390px phone. The problems strip splits the answer from the list and pushes the log off a phone screen. The queue is the answer itself, and it stacks as a list on a phone.

## Direction contract

THESIS: A triage queue, not a log dump. Cards that need attention lead, each with its own run history drawn in one line, and the healthy cards follow in the same table. It refuses the flat newest-first log where one card failing forty times hides as forty identical rows.

OWN-WORLD: The graphite console unchanged: admin sidebar, seamed panels, no shadows, one cyan accent for selection, focus, the active tab, and the primary action. State comes from the syntax colours, always with a word: coral for failed and timed out, amber for slow and cut, prev grey for ok. JetBrains Mono for every time, duration, count, and error code.

STORY: The admin opens the log, sees "الإيرادات اليومية: تفشل كل مرة" on top with a solid coral strip, opens it, reads query_failed and that the card was edited four minutes before the first failure, and opens it in the editor. Later they filter by a user who complained and read that user's runs one by one.

FIRST VIEWPORT: Top bar; admin sidebar with سجل الاستعلامات current. Header: headline, sample tag, one muted line on what is kept, refresh with its time at end. Filter bar: period segmented (24 ساعة, 7 أيام, 30 يوماً, 90 يوماً), then الحالة, المصدر, المستخدم, المشروع chips. Work area: tabs حسب البطاقة and كل التشغيلات with counts, then the card table: group row تحتاج انتباهاً, four problem rows, group row تعمل كما يجب. Columns: card and its path, state, last runs strip, runs, failed, average seconds, last run. A 360px inspector at inline-end shows the first problem card with the primary فتح في المحرر. Signature move: the run strip, the last 40 runs as LTR ticks, height is duration against the project timeout with a dashed line at half of it, colour is status; hover names a run, click opens it.

FORM: grounded structure 6 of 7 (triage queue), the dealt lead, seed:85905689b0ba6830

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
