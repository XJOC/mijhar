---
version: 1
slug: "frontend-src-features-dashboards-alerts"
primary_target: "frontend/src/features/dashboards/alerts"
related_targets: ["frontend/src/features/dashboards/schedule"]
---

# Surface brief: alerts

Scope: alerts, desktop and phone: the bell on a dashboard card, the admin's list of alerts with the selected alert in the inspector, the alert editor beside the number's history and a live preview of the email, and the email itself as it arrives. Mode: Operate. Lives inside the dashboard world (see the dashboards and schedule briefs and DESIGN.md).
Audience: admins who set limits and watch them, on desktop and phone; managers who receive the email, mostly on phones.
Task: an admin picks a number on a card and a limit ("الطلبات الملغاة اليوم فوق 50"), names who is told, and chooses how often it is checked; sees every alert's number against its limit with its state (طبيعي، تحقق شرطه، تعذّر فحصه، موقوف); and when a check fails, learns why and what to do. A recipient reads the number and the limit in the email and opens the dashboard at the same filters.
Owner answers: none asked; this track ran as a subagent with no chat access. Assumed from PROJECT_PLAN, PRODUCT and DESIGN: admins alone create and manage alerts; recipients are active Mijhar users who may open the dashboard's folder; the channel is email through the organization's own SMTP server; one email per excursion, then silence until the number is back inside its limit.
Designer's pick (the owner delegated the layout): the dealt structure "a watchlist of numbers against their limits" (a separate list beside the scheduled reports, each row a number on a limit track), over "the rule as one editable sentence" and "an alert as a type inside scheduled reports". The sentence survives as read-only copy.
Constraints: PRODUCT.md (RTL, read-only, permissions per folder, filters in the URL, four states, white-label, sample data labelled). One binary, no new font or package. The email and the mail-not-configured state follow schedule.md. The Editor-Only SQL Rule: no SQL, no filter syntax, no error codes on screen.

## Direction contract

THESIS: An alert is a number held against a limit, so every alert is drawn as that: the value on a track with the limit as a tick, and the distance between them is the whole message. Beside it sits the alert's state in a word, because silence must never be mistaken for health. It refuses the cron-style rules form, the bell with a red badge that cannot say how far over, and the mixed list that files a triggered alert beside a broken report.

OWN-WORLD: The dashboard's graphite console unchanged: tree, a seamed list on the panel, the 360px inspector with its danger zone, 1px seams, no shadows, one cyan accent for selection, focus and the single primary. The limit track is the progress bar of DESIGN.md: a grid-coloured track, an accent fill, a prev tick for the limit, and the stretch between value and limit in amber when the condition holds. State is dot plus word in the syntax colours: green طبيعي, amber تحقق شرطه, coral تعذّر الفحص, muted موقوف. Triggered is amber and not coral, because a limit crossed upward may be good news; coral is kept for a check that could not run. The email is the light palette in the same faces: one 600px column with the figure, the limit and the track drawn with table cells, and no images.

STORY: An admin on "الطلبات اليومية" presses the bell on "الطلبات الملغاة اليوم", types 50, presses "جرّب الحد على آخر 14 يوماً" and sees that five days would have crossed it, adds colleagues, and saves. At 7:00 PM a manager reads "الطلبات الملغاة اليوم 53، فوق الحد 50" in the inbox line on a phone and opens the dashboard at the same filters. Next morning the admin sees one row amber, one coral because the supplier database did not answer, reads why, tests the connection and checks again.

FIRST VIEWPORT: Desktop: top bar; tree with "التنبيهات" current, after "التقارير المجدولة", with an amber count; main: title with the sample-data tag, the mail-from and time-zone line, "تنبيه جديد" as the one primary, a segmented filter الكل / تحقق شرطه / تعذّر فحصه / موقوفة with counts, then a seamed table of four columns (التنبيه with its dashboard path; الرقم والحد as the mono value over the limit track; الحالة as dot, word and time; الفحص as cadence and last check). End inspector for the selected row: name, path, the alert sentence, the number against its limit, actions (افحص الآن، تعديل، إيقاف مؤقت), the problem block when there is one, meta, the last events, recipients, and delete at the bottom. Phone: rows lead with state; the inspector is a bottom sheet. Signature move: the limit track, in the list, the inspector, the editor's history and the email; and the alert sentence, "يصلك بريد حين تزيد «الطلبات الملغاة اليوم» على 50. يُفحص كل ساعة، ولا يتكرر حتى يعود الرقم إلى 50 أو أقل.", the settings in ink 600 and the joining words muted; it heads the inspector, composes live atop the editor, and closes the email. Motion: a changed email block in the preview takes a short accent wash; inspector swaps rise 6px over 200ms; sheets slide 240ms; nothing else moves.

FORM: grounded structure, position 6 of my 7 (dealt 4, 6, 1), with the read-only sentence from dealt structure 4, seed:ffd3f8e3a2ec3171

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
