---
version: 1
slug: "frontend-src-features-dashboards-schedule"
primary_target: "frontend/src/features/dashboards/schedule"
related_targets: []
---

# Surface brief: scheduled reports

Scope: scheduled reports, desktop and phone: the "جدولة" entry on a dashboard, the admin's list of schedules with the selected schedule in the inspector, the schedule editor beside a live preview of the email, and the email itself as it arrives. Mode: Operate. Lives inside the dashboard world (see the dashboards brief and DESIGN.md).
Audience: admins who set up and watch schedules, on desktop and phone; managers who receive the email, mostly on phones.
Task: an admin sends a dashboard's numbers to named colleagues on a fixed rhythm (daily, weekly, or monthly, at an hour) with fixed filter values; sees each schedule's last send and its result; pauses, sends now, or deletes; and when a send fails, learns why and what to do. A manager reads the figures in the email without opening anything, and opens the dashboard at the same dates for more.
Owner answers: none asked; this track ran as a subagent with no chat access. Assumed from PROJECT_PLAN, PRODUCT and DESIGN: admins alone create and manage schedules; recipients are active Mijhar users who may open the dashboard's folder; the channel is email through the organization's own SMTP server; no chart images.
Designer's pick (the owner delegated the layout): the dealt structure "list, inspector, and an editor beside the email", over "compose the email itself" and "the schedule as one editable sentence". The sentence survives as read-only copy.
Constraints: PRODUCT.md (RTL, read-only, permissions per folder, filters in the URL, four states, white-label, sample data labelled). One binary, no headless browser, no new font or package. The period filter is reused from find.md unchanged.

## Direction contract

THESIS: A schedule is a promise with a delivery record. Each schedule reads as one Arabic sentence (when, to whom, with which numbers), and beside it sits the record of what was actually delivered, so a failed Sunday report is seen and fixed before anyone asks. It refuses the cron-style settings form and the silent subscription toggle that never says a report did not arrive.

OWN-WORLD: The dashboard's graphite console unchanged: tree, a seamed list on the panel, the 360px inspector with its danger zone, 1px seams, no shadows, one cyan accent for selection, focus, and the single primary. Delivery state in the syntax colours, always with a word: green أُرسل, amber أُرسل ناقصاً or جارٍ الإرسال, coral لم يُرسل, muted موقوف. The email is the light palette in the same faces: a 600px single column of seamed KPI cells, bar lists drawn as table cells, and short tables, with no images.

STORY: An admin on "مبيعات الشهر" presses "جدولة", keeps the filters already on screen, picks Sunday 8:00 and six colleagues, and watches the email beside the form change as they edit. On Sunday a manager reads revenue in the inbox line on their phone. On Monday the admin sees one report marked لم يُرسل, reads that the supplier database did not answer, tests the project, and sends it again.

FIRST VIEWPORT: Desktop: top bar; tree with "التقارير المجدولة" current and a coral failure count; main: title, the mail-from and time-zone line, "تقرير جديد" as the one primary, a segmented filter الكل / تحتاج انتباهاً / موقوفة with counts, then a seamed table (التقرير with its dashboard path, الموعد والمستلمون as one column so the name keeps its width beside the inspector, آخر إرسال as dot, word, and time, التالي). End inspector for the selected row: name, path, the schedule sentence, actions (أرسل الآن، تعديل، إيقاف مؤقت), the failure block when there is one, meta, send history, recipients, and delete at the bottom. Phone: rows lead with status; the inspector is a bottom sheet. Signature move: the schedule sentence, "يصل كل يوم أحد الساعة 8:00 صباحاً إلى 6 أشخاص، بأرقام آخر 7 أيام حتى أمس", settings in ink 600 and joining words muted; it heads the inspector, composes live atop the editor, and closes the email. Motion: a changed email block in the preview takes a short accent wash; inspector swaps rise 6px over 200ms; sheets slide 240ms; nothing else moves.

FORM: grounded structure, position 2 of my 7 (dealt third: 3, 4, 2), with the read-only sentence from dealt structure 4, seed:2ce73be828564e81

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
