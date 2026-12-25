# Alerts: proposed rules

Status: **proposal**, from the `design-alerts` track. The reference page is `docs/design/alerts-comp.html`. Nothing here is in `DESIGN.md` or `PROJECT_PLAN.md` yet: the design conversation moves the rules into `DESIGN.md`, and the manager moves the API and server needs into the plan.

The screens live inside the dashboard world unchanged: graphite panels, 1px seams, no shadows, one working accent, Alyamama with JetBrains Mono for figures. They reuse the scheduled-reports screens (`schedule.md`) wherever the job is the same: the tree entry, the list with the 360px inspector, the editor beside a live preview, the recipients picker, the mail-not-configured state, and the email frame. The comp's clock is Sunday 6 December 2026, 8:20 in the evening, Riyadh time, and all its data is sample data.

## What this proposal assumes

The track ran without the owner in the conversation, so these answers come from `PROJECT_PLAN.md`, `PRODUCT.md`, `DESIGN.md` and `schedule.md`, not from the owner. Each is also an open question at the end.

1. **Who sets alerts:** admins only. Viewers see the dashboard as before, and never see the bell, the list, or the tree entry. Plan item 2.14.6 gives no other rule, and every other management task is the admin's (`/admin/*`).
2. **Who receives:** active Mijhar users who may open the card's folder, chosen the way scheduled reports choose them. No outside addresses.
3. **Channel:** email through the organization's own SMTP server, the one scheduled reports use. Without it the feature is off and says how to turn it on, with no setting names.
4. **A list of its own, beside the scheduled reports:** an alert is not a kind of report. The tree gains "التنبيهات" right after "التقارير المجدولة". Why is in the closing report and in the first rule below.
5. **Layout:** a list of numbers on limit tracks with the selected alert in the inspector, and an editor beside the number's own history and a live preview of the email. The designer picked it from three dealt layouts.

## Why not a type inside scheduled reports

A report is a promise to send on a rhythm; a missed one is a fault. An alert is a promise to say nothing until a number crosses a limit; a crossed one is news, and a silent one is the normal state. Filing both in one list makes three things collide:

- **Columns.** A report row says when it goes out and to whom. An alert row says where its number stands against its limit. Five columns do not fit beside the inspector, and a row that fills them with dashes teaches the eye to skip them.
- **Attention.** The report list's "تحتاج انتباهاً" and the tree's coral count mean "a send failed". A triggered alert is not a failure. If both counted there, the coral stops meaning "broken".
- **The editor.** A report asks for a rhythm, filter values, and a card checklist. An alert asks for one number, a limit, and a rule for repeating. The email preview is a different email.

What they share stays shared: the recipients picker and its permission rule, the sender and time zone line, the mail-not-configured state, the inspector's shape, and the email frame. The scheduled reports list gains one link beside its title, "التنبيهات", with the count of alerts whose condition holds; the alerts list does not link back, because the tree already holds both.

## Proposed DESIGN.md sections

### Alerts
An alert watches one number on one card and emails the recipients when a condition on it becomes true. Admins create and manage alerts; recipients are Mijhar users who may open the card's folder.

**The Limit Track Rule.** A number held against a limit is always drawn as a limit track, in the list, the inspector, the editor's "الرقم الآن" panel, and the email. It is the progress bar of `DESIGN.md` with one addition:
- **Track:** 8px (10px in the inspector, the editor and the email), `grid` colour, square at inline-start and rounded 3px at inline-end.
- **Fill:** the accent, from inline-start to the value, or to the limit when the value is past it.
- **Limit tick:** a 2px `prev` tick with a 2px panel-coloured halo each side, standing 5px above and below the track.
- **The stretch between value and limit** is amber while the condition holds: from the limit to the value for "فوق", from the value to the limit for "تحت". Nothing else on the track is amber, and the amber is always paired with the word "تحقق شرطه" or the line "فوق الحد بـ 7".
- **Labels:** the value at inline-start in mono 15px 500 (26px in the inspector and the editor), the limit at inline-end in muted 13px ("فوق 50"), and one line under the track in the inspector naming the distance in a word, never a sign: "فوق الحد بـ 7" or "أعلى من الحد بـ 9".
- **No numeric track:** an alert on "تظهر صفوف" has no limit, so no track: the count of rows stands alone ("لا صفوف", "3 صفوف"). A check that failed has no value, so the track is not drawn at all (see below).
- **Screen readers:** the track is `role="img"` with one sentence: "57، والحد فوق 50، الشرط متحقق".

**The Alert State Rule.** Every alert shows its state as a dot and a word, never colour alone:
- **طبيعي:** green. The check ran and the condition does not hold.
- **تحقق شرطه:** amber. The condition holds, and the message has gone (or is going) out. Amber, not coral, because a number crossing its limit upward may be good news ("المبيعات فوق 100,000"); coral says the alert itself is broken. The tree's count is amber for these.
- **تعذّر الفحص:** coral. The check could not run, so nobody knows the number. This is the loudest state, because silence would otherwise read as health.
- **موقوف:** muted.
- **لم يُفحص بعد:** muted, for an alert saved a moment ago.
- **جارٍ الفحص:** amber, pulsing, during a manual check.

**The Failed-Check-Is-Loud Rule.** An alert whose check failed says, in the inspector's problem block, that **no message will come about this number until it is fixed**, even if the number crosses its limit. The block stands in the number panel's place, because an empty panel over it would say the same thing a second time. The list shows "—" and "آخر رقم معروف 2.3 أيام، أمس" in place of a track, because a track drawn from an old value would look like a live one. The tree's count turns coral. On the dashboard, the card's bell shows a coral dot.

**The Once-Per-Excursion Rule.** An alert sends one email when its condition first becomes true and then stays silent until the number is back inside its limit. A second choice, "تذكير يومي", sends one reminder a day while the condition still holds. There is no "every check" option: an hourly alert that mails every hour is a way to teach people to ignore it. Coming back inside the limit sends nothing; the list says "عاد طبيعياً" in the alert's events.

**The Alert Sentence Rule.** An alert is always stated as one Arabic sentence built from its settings, as a schedule is: "يصل بريد إلى 6 أشخاص حين تزيد «الطلبات الملغاة» على 50، بأرقام اليوم. يُفحص كل ساعة، ولا يتكرر حتى يعود الرقم إلى 50 أو أقل." The settings are ink at 600 and the joining words are muted, as in the schedule sentence. The sentence heads the inspector, composes live under the editor's title, and closes the email as "يصلك بريد ...". A paused alert starts with "موقوف. كان يصل ...".

**The Complete-Days Rule.** A rolling window ends yesterday, never today: "آخر 7 أيام" for an alert means the seven complete days up to yesterday, so a number that sums revenue cannot dip at 8:00 because the day has barely started. "اليوم" is the one partial period, meant for counts that only grow ("الطلبات الملغاة اليوم فوق 50"). The editor says which it is under the period chip, and warns when "تحت" is chosen with "اليوم" (see the editor).

**The Same-Filters Rule.** An alert computes its number with the filter values saved on it, not with what the person who opens the dashboard has chosen. The email's link carries the resolved dates and the saved filters (`?period=2026-12-06..2026-12-06`), as `schedule.md`'s Same-Numbers Link Rule does, so the dashboard shows the number the email showed.

### Entry from the card
- **The bell:** admins see a 26px bell as the last card action, after edit, refresh and download (`share.md` turns CSV into one download button), with the same hover-and-focus fade. A card that has an alert shows its bell always, with an 11px state mark at its corner that is a shape as well as a colour: a green circle for طبيعي, an amber triangle for تحقق شرطه, a coral diamond for تعذّر الفحص, with a panel-coloured outline. The button's `title` and `aria-label` say the state in words. On phones the actions collapse into the one "⋯" button as before, and the dot sits on it.
- **A card with no alert:** the bell opens the editor directly, with the card fixed and the dashboard's filters copied in. The period becomes "آخر 7 أيام" when the dashboard's period is two fixed dates, and the menu line says why.
- **A card with alerts:** the bell opens a 340px menu (a bottom sheet on phones): "تنبيهات «الطلبات الملغاة»", one row per alert (name, "فوق 50 · كل ساعة", the state), then after a seam "تنبيه جديد على هذه البطاقة" with the filters it takes on its second line. A row opens the list with that alert selected.
- **On phones** the same menu opens from "⋯", under the card's three tools.
- **Which cards:** every card that runs a query. A KPI, a progress bar and a gauge take their one value. A line, bars, combined, funnel or table card takes one numeric column and a row rule. Text and heading cards have no bell.
- **Starting limit:** a progress card's goal, or a gauge's band boundary, is offered as the first limit.
- **Mail not configured:** the item is disabled and its second line reads "البريد غير مُعدّ في هذه النسخة".
- **Viewers:** no bell, no dot, no menu.
- **The dashboard header** keeps "التقارير المجدولة" for reports, in its "…" menu (`navigation.md`), which is a dashboard-level action. The two actions are different jobs and sit at different levels.

### List
- **Where:** "التنبيهات" in the settings menu, group المشاركة والمتابعة, after "التقارير المجدولة", for admins, at `/settings/alerts` (`navigation.md`). The rail's الإعدادات carries a coral dot while any check failed. The item shows a coral dot with the count of alerts whose check failed, and an amber dot with the count of alerts whose condition holds, each only when it is not zero, with an `aria-label` such as "تنبيه واحد تعذّر فحصه، تنبيهان تحقق شرطهما".
- **Header:** the title, then the same muted line as the scheduled reports ("تصل بالبريد من ... وتُفحص بتوقيت الرياض (+03:00)"). "تنبيه جديد" is the one primary.
- **Filter:** a segmented control: "الكل", "تحقق شرطه", "تعذّر فحصه", "موقوفة", each with a mono count. "مرتبة بحالتها، ثم بقربها من الحد" sits beside it in muted text.
- **Table:** a seamed panel with four columns, each cell two lines:
  - التنبيه: the name at 600, then folder › dashboard in muted text.
  - الرقم والحد: the value and the limit on one line, the limit track under it. A "لا صفوف" alert shows the count and "الحد: أي صف". A failed one shows "—" and its last known number.
  - الحالة: the state, then "منذ اليوم 7:00 م" (since when).
  - الفحص: "كل ساعة" or "يومياً، 8:00 ص", then "فُحص قبل 20 دقيقة".
- **Width:** the table has a fixed column grid, shared with its loading skeleton, so nothing moves when the data arrives. A name wraps to a second line rather than being cut. Where the inspector leaves the list under about 700px (1241 to 1400px, and 761 to 940px with the inspector as a sheet) the fourth column folds: the cadence moves to the muted line under the name, and the time of the last check is read in the inspector.
- **Order:** by state (تعذّر الفحص, تحقق شرطه, طبيعي, لم يُفحص بعد, موقوف last), then by closeness to the limit (value over limit, or limit over value for "تحت"), so the number most nearly crossing its limit comes first among the healthy ones.
- **Row:** as in the scheduled reports list: 2-line rows with grid rules, raised-panel hover, the selected row with an inset accent ring (on a screen where the inspector is a sheet, only while the sheet is open), the name as the row's button, arrow keys between rows. A paused row dims its track to 60%.
- **Phone:** each row leads with state at start and "منذ ..." at end, then the name at 600, then the value, the limit and the full-width track, then "كل ساعة · 3 أشخاص" muted. The whole row opens the alert. On a phone the admin is asking "is anything over?", so the state comes first. The segmented control spans the width.

### Inspector for an alert
The 360px end column, as a bottom sheet at 1240px and below. From top to bottom:
1. **Head:** the name (16px, 600), the project › folder › dashboard path as a muted link to the dashboard, and the alert sentence, which also names the period and any other filter value. They are said there only: tags under the sentence would say them twice.
2. **The number panel:** a bordered 6px panel on the ground colour with the value at 26px mono (the riyal symbol, "أيام", or "%" after it), the limit at the other end ("الحد: فوق 50"), or under the value where the two do not fit, the limit track at 10px, and one line: the distance in words with the amber glyph when it holds, and when it was checked. It is not drawn while the last check failed.
3. **Actions:** three secondary buttons at equal widths: "افحص الآن", "تعديل", "إيقاف مؤقت" (or "استئناف"). "افحص الآن" is disabled while paused or checking.
4. **Check-now confirmation, in place:** "سيُفحص الرقم الآن بقيم الفلاتر المحفوظة. إن تحقق الشرط ولم يُرسل التنبيه بعد، يصل الآن إلى 6 أشخاص. لا يتغير موعد الفحص التالي." with the primary "افحص الآن" and "إلغاء". A manual check is a real check: it moves the state and mails only when the number has just crossed. Its result stays in the number panel: "فُحص الآن: 59. الشرط ما زال متحققاً، ولم تُرسل رسالة جديدة لأن التنبيه أُرسل قبل ذلك."
5. **Problem block,** when the last check failed or the message did not fully arrive: a 6px panel with a full 1px border and a 7% wash in coral (failed) or amber (partial). It holds the alert icon and the result as its heading, when it was checked at the heading's end (all that changes when a manual check fails like the one before it), the cause in a sentence, "ماذا تفعل:" and the fix, and the actions. "افحص الآن" is not among them: it stands once, with the alert's own actions right above the block. It shows no machine code and no column name beyond the one the person chose. The causes the comp draws:

   | Cause | Result | Actions |
   | --- | --- | --- |
   | The project's database did not answer in three attempts | تعذّر الفحص | "اختبار اتصال المشروع" (shows "الاتصال يعمل الآن" in place) |
   | The watched column is no longer in the card's result | تعذّر الفحص | "فتح البطاقة في المحرر", "تغيير الرقم المراقَب" |
   | The mail server rejected one address twice in a row, after the number crossed | تحقق شرطه ولم يصل كاملاً | "إزالة … من المستلمين" |

   The first two say that no message will come about this number until it is fixed. The block leaves once the next check succeeds, or the address is removed.
6. **Meta list:** الفحص التالي (or "موقوف منذ ..."), الفحص, التكرار, أنشأه.
7. **آخر الأحداث:** the last five events, each with its time, a state and a muted detail line. An event is a change of state, a message sent, or a check that failed; a check that changed nothing is not recorded, so an hourly alert does not fill its history:
   - "تحقق الشرط": "53، فوق الحد 50. أُرسل إلى 6 من 6"
   - "عاد طبيعياً": "عاد الرقم إلى 0، ضمن الحد. لم يُرسل شيء"
   - "تعذّر الفحص": "3 محاولات: 9:00 ص، 9:10 ص، 9:20 ص"
   - "عاد الفحص": the value, after a failure

   Manual checks add "· يدوياً". A footnote says what is recorded and that it is kept 90 days.
8. **المستلمون:** name and mono LTR email per line, with an amber "عنوانه مرفوض" on a rejected address and a struck-through line for a recipient who stopped the alert from the email.
9. **"معاينة الرسالة":** opens the email alone.
10. **Danger zone:** "حذف التنبيه", with "يتوقف وصوله إلى 6 أشخاص، ويُحذف سجل أحداثه. لا تُحذف البطاقة." A 420px dialog confirms.

### Editor
A workbench like the scheduled report editor: no tree above 760px, a breadcrumb back to the list, a two-column body.
- **Header:** the title ("تنبيه على «الطلبات الملغاة»" for a new alert, the name when editing) and the sample-data tag; the alert sentence under it, live, with `aria-live="polite"`; at inline-end the status note, "إلغاء", and the primary "حفظ التنبيه".
- **Settings column:** 400px (340px at 1240px and below) on the panel, groups separated by seams, each with a 13px ink-2 heading, inputs on the ground colour.
  1. *البطاقة:* "اللوحة" and "البطاقة" as selects. When the editor opened from a card or edits an alert they cannot change, so they are said as text: a select that does nothing asks to be pressed. "الاسم" is written from the condition ("الطلبات الملغاة اليوم فوق 50") until the admin types a name of their own.
  2. *الشرط:*
     - For a card that is not a KPI-like one: "العمود" and "الرقم من" ("آخر صف", "المجموع", "الأكبر", "الأصغر"; bars offer the last three only).
     - A segmented control: "فوق حد", "تحت حد", and "تظهر صفوف" (tables only).
     - "الحد": a 36px mono field, LTR, end-aligned, with the unit after it (the riyal symbol, "%", "يوم"). The thousands separators leave the field while someone types in it and come back when it loses focus, so a digit added to "1,000" makes ten thousand. Separators typed or pasted by hand leave as soon as the number reads as one with thousands. The limit is written with them, as it was read, everywhere it is said: the hint, the sentence, the list and the inspector.
     - A hint that fixes the edge case: "يتحقق الشرط حين يزيد الرقم على 50. الرقم 50 نفسه لا يكفي."
  3. *قيم الفلاتر:*
     - **Period:** the period chip from `find.md` with "اليوم" added to its three presets, and **no custom dates**: two fixed dates never change, so no alert can watch them. The popover has no comparison line.
     - **Hint:** under the chip, the Complete-Days Rule in one sentence, and "يحسب التنبيه بهذه الفلاتر دائماً، لا بما يراه من يفتح اللوحة."
     - **Warning,** an amber bordered note with the alert icon, when "تحت" is chosen with "اليوم": "رقم اليوم يبدأ من الصفر ويكبر، فالشرط «تحت» سيتحقق كل صباح. اختر فترة تنتهي أمس، أو فحصاً في آخر اليوم." Saving stays possible.
     - **Other filters:** each of the dashboard's other filters as its chip.
  4. *الفحص والتكرار:* a segmented "كل ساعة | يومياً" with an hour select for daily, the time-zone hint, "الفحوص القادمة" (the next three), then "حين يتحقق الشرط" as "مرة واحدة | تذكير يومي" with one hint under it that says what happens and when it goes quiet.
  5. *المستلمون:* the combobox of `schedule.md`, unchanged, with its permission rule and its unknown-email sentence.
- **The right side, from the top:**
  1. **"الرقم الآن":** a panel in the number-panel shape, without a frame of its own, because the card around it is frame enough: the value fetched at this moment, the limit track at 10px, and a verdict line. When the condition holds it says so and when the first message would go ("لو حُفظ التنبيه الآن لوصلت الرسالة عند أول فحص، اليوم 9:00 م"). When not, it says how far the number is from the limit.
  2. **"جرّب الحد على آخر 14 يوماً":** a secondary button, with a hint that it runs the card 14 times, once for each day, within the project's limits, and sends nothing. While it runs: a progress line ("يُشغَّل اليوم 6 من 14…") over a 6px bar. When it ends: 14 bars in the accent, in an LTR wrapper so time runs left to right, the limit as a dashed `prev` line with a 5px panel halo where it crosses a bar, its value at the plot's end, an amber triangle above each day on which the condition would have held, the first and last date under the plot, and a sentence: "كان الشرط سيتحقق في 5 أيام من آخر 14، فكانت ستصلك 5 رسائل. الخط المتقطع هو الحد، والعلامة فوق كل يوم تحقق فيه الشرط." With zero days it says no message would have come and to bring the limit closer; with ten days or more it says that too many messages teach people to stop reading them. The 14 values do not depend on the limit, so editing the limit redraws the line and the sentence at once; changing the card, column, row rule, period or filters discards the run.
     - **Failure:** a problem block ("تعذّر اختبار الحد"): the project's timeout on one day, how many days were tested, that nothing was sent, and "إعادة المحاولة".
     - **Not drawn** for "تظهر صفوف", which has nothing to tune.
  3. **The email:** the preview bar ("معاينة بأرقام اللحظة، كما لو وصلت الآن"), a segmented "الجوال | الحاسوب" (375px or 600px frame), and the secondary "أرسلها إليّ تجريبياً". Whether the condition holds now is said once, in "الرقم الآن" above it. Every change re-renders the email, and a block whose content changed takes a 0.7s accent wash that fades out.
- **Saving:** Save is disabled only while the name is empty, the limit is empty (for a number condition), or there are no recipients, and the note says which. A new alert's note reads "لن يُفحص شيء قبل الحفظ." A test send's note reads "أُرسلت نسخة إلى badr@… الساعة 8:21 م. لم تصل لغيرك." Saving returns to the list with the alert selected, in "لم يُفحص بعد" until the next hour or the chosen hour.
- **Phone:** tabs "الإعداد | المعاينة" under the header. The preview tab stacks the number panel (with the trial) above the email at full width. A sticky bottom bar holds the note, "إلغاء" and "حفظ التنبيه".

### The alert email
- **Palette:** always the light palette, as the report email is. The accent is the light accent. One column of at most 600px; on phones it fills the width.
- **Head:** the product name with the project muted, the alert's name (22px, 600), the line "تحقق الشرط اليوم الساعة 7:00 م", and the one primary button "افتح «الطلبات اليومية» بهذه الفلاتر".
- **The limit block**, directly under the head, because it is the message:
  - the value in mono at 26px with its unit, and "الحد: فوق 50" at the other end
  - the limit track, drawn with table cells so it renders in Gmail, Outlook and Apple Mail
  - "فوق الحد بـ 3" in amber with the glyph
  - "الفحص السابق: 48 الساعة 6:00 م", muted, so the reader sees which way the number is moving
- **For "تظهر صفوف":** the count of rows in the same place, and under it the card's first five rows and the first four columns it shows (a hidden column stays out), with "أول 5 صفوف من 12" and "الجدول كاملاً في اللوحة". No track.
- **The filters line:** "الفترة: اليوم 6 ديسمبر، المدينة: كل المدن. الرقم محسوب بهذه الفلاتر دائماً."
- **Foot:** the alert sentence in the second person ("يصلك بريد ... ولا يتكرر حتى يعود الرقم إلى 50 أو أقل"), "أضافك إليه بدر العمري. أوقف وصوله إليّ", and "فُحص اليوم الساعة 7:00 م من مشروع «المتجر الإلكتروني». بواسطة مجهر".
- **Subject and preheader:** the subject is "تنبيه: الطلبات الملغاة اليوم 53، والحد 50". The preheader is "فوق الحد بـ 3 الساعة 7:00 م. الفحص السابق 48." Mail clients show both as plain right-to-left text, where a leading sign moves to the wrong side of the figure. So the distance is a word ("فوق", "تحت"), never a sign, as in `schedule.md`.
- **Amounts:** "ر.س" after the figure, as the report email does, for the same reason.
- **No chart, no image.** The history stays on the dashboard, which the link opens at the same filters.
- **There is no "عاد طبيعياً" email.** Coming back inside the limit is recorded in the alert's events and nowhere else.

### The email on its own
"معاينة الرسالة" in the inspector opens the email by itself, as "معاينة البريد" does for a report: a 52px bar with a back button, the title ("«الطلبات الملغاة اليوم فوق 50» كما وصلت إلى نورة القحطاني، اليوم 7:00 م", or "بأرقام اللحظة، كما ستصل حين يتحقق الشرط" for an alert that has never fired), and the sample-data tag; the frame at 600px on desktop and the full width on phones.

### States
- **List loading:** five skeleton rows in the table's shape, with a 8px bar for the track, and a skeleton inspector head. The filter control is hidden.
- **List error:** "تعذّر تحميل التنبيهات." with "لم يرد الخادم. التنبيهات نفسها تُفحص في مواعيدها، فهذا لا يوقفها." and "إعادة المحاولة", with no code line. The inspector column is removed.
- **Empty:** "لا تنبيهات بعد." It explains what an alert is with the "الطلبات الملغاة اليوم فوق 50" example, says it sends once and then keeps quiet until the number is back inside its limit, and says the easiest path is the bell in a card's header. The button opens a dashboard.
- **Filter with no rows:** "لا تنبيه تحقق شرطه الآن.", "كل التنبيهات تُفحص بلا مشكلة." or "لا تنبيهات موقوفة.", each with "عرض الكل".
- **Mail not configured:** "البريد غير مُعدّ في هذه النسخة." It explains that the instance sends through the organization's own mail server, and that whoever installed Mijhar sets it up as the install guide describes. It names no variables (the Editor-Only SQL Rule). "تنبيه جديد" is disabled, and so is the bell menu's new-alert item.
- **Checking:** the row and the inspector show "جارٍ الفحص", the events gain a pending line, and the check and pause buttons are disabled.
- **The editor:** the trial has its own idle, running, done and failed states. The email preview has no loading state, because it renders in the browser from the number panel's value.

## How the server checks it (proposal)

### Configuration
None of its own. It uses the mail settings of scheduled reports (`SMTP_URL`, `SMTP_USER`, `SMTP_PASSWORD`, `REPORTS_FROM`, `REPORTS_UTC_OFFSET`) and the same `lettre` approval line. `GET /admin/mail` answers for both features; without `SMTP_URL`, create, check-now and test return `409 mail_not_configured`.

### One scheduler task
`schedule::spawn` in `main.rs` already ticks every 60 seconds for reports. The same task, after the reports, reads at most 10 due alerts (`next_check_at <= now`, not paused), oldest first, and checks them one after another. No new task, thread or runtime.
- **Each check:** it writes the next `next_check_at` first, so a crash never checks twice. Hourly alerts check at the top of the hour, daily ones at their hour in `REPORTS_UTC_OFFSET`. If many are due at once, the 10-per-tick bound spreads them over the next minutes, so a check can slip by up to a few minutes on a busy instance.
- **The card's query** goes through `template.rs`, `guard.rs` and `executor.rs` with the project's limits, the alert's filter values and the shared query semaphore, like any other run. It **bypasses the dashboard cache**, because the cache would answer with a number up to its lifetime old.
- **Missed checks:** an alert found more than one check late (the server was down) is checked once, at once. It does not replay the checks it missed.
- **Retries:** a connection or timeout failure is retried twice, 10 minutes apart, inside the same check; the event records the attempts. A missing column or an empty value is not retried.

### The number, one row at a time
The check reads rows one at a time and keeps almost nothing, as `schedule.md`'s renderer does:

| Card and rule | What the check keeps |
| --- | --- |
| KPI, progress, gauge | the first row's value |
| Last row | the last value seen |
| Sum | a running sum (DECIMAL, kept as digits) |
| Largest, smallest | one value |
| Rows appear | a counter, stopped at 1 |

The value is a DECIMAL kept as text, as `decimal-text` already does for card results, and compared with the limit as a decimal, so "50.0" and "50" are the same limit. A NULL value is an event "تعذّر الفحص" with its own Arabic cause; a result with no rows has no number, and the card says so in the number panel.

### The state machine
`state` is one of `new`, `ok`, `met`, `failed`, with `state_since`. After each check:

| Was | Condition | Now | Mail | Event |
| --- | --- | --- | --- | --- |
| new, ok | holds | met | one message | fired |
| met | holds | met | none; with "تذكير يومي", one message when 24 hours have passed since the last | none (fired when a reminder goes) |
| met | does not hold | ok | none | recovered |
| new, ok | does not hold | ok | none | none |
| failed | does not hold | ok | none | resumed |
| failed | holds | met | one message | fired |
| any | check failed | failed | none | failed (once per run of failures) |

### The message
One email per recipient, `To:` that person only, rendered once with the same Rust code that the preview route uses, so the preview is the email. Recipients no longer active, or no longer allowed into the folder, are skipped and counted. A rejected address is retried once and then recorded in the event's `rejected_user_ids_json`. The HTML is written into one buffer capped at 256 KB, with a plain-text part. The "rows appear" email keeps the first 5 rows and 4 columns and counts the rest.

### The trial ("جرّب الحد")
`POST /admin/alerts/backtest` runs the unsaved card rule once for each of the last 14 days, one after another, each through the guard with the project's limits and timeout, and returns the 14 values. It sends nothing and writes nothing. It takes the shared semaphore like any query. It is the only costly call in this design, so it is bounded: 14 runs, 14 × the project's timeout at worst, abandoned when the request is closed. The page may also leave it out for a first build; the number panel stands without it.

## API and database needs (proposal)

### Migration (number settled when it is built; it follows `schedules`)
```sql
CREATE TABLE alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    widget_id INTEGER NOT NULL REFERENCES widgets(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    -- { "column": "revenue", "pick": "last" } for a card that is not KPI-like, {} otherwise
    value_json TEXT NOT NULL DEFAULT '{}',
    op TEXT NOT NULL CHECK (op IN ('gt', 'lt', 'rows')),
    -- DECIMAL digits as returned; NULL for 'rows'
    limit_text TEXT,
    -- values by filter name, the shape of `filters` in POST /widgets/:id/run; the period is one of them
    filters_json TEXT NOT NULL DEFAULT '{}',
    frequency TEXT NOT NULL CHECK (frequency IN ('hourly', 'daily')),
    -- daily only
    hour INTEGER CHECK (hour BETWEEN 0 AND 23),
    repeat TEXT NOT NULL DEFAULT 'once' CHECK (repeat IN ('once', 'daily')),
    state TEXT NOT NULL DEFAULT 'new' CHECK (state IN ('new', 'ok', 'met', 'failed')),
    state_since TEXT,
    last_value_text TEXT,
    last_checked_at TEXT,
    last_error_code TEXT,
    last_sent_at TEXT,
    paused_at TEXT,
    -- null while paused
    next_check_at TEXT,
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_alerts_next ON alerts(next_check_at);

CREATE TABLE alert_recipients (
    alert_id INTEGER NOT NULL REFERENCES alerts(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    -- set when the recipient stopped the alert from the email
    left_at TEXT,
    PRIMARY KEY (alert_id, user_id)
);

CREATE TABLE alert_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    alert_id INTEGER NOT NULL REFERENCES alerts(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('fired', 'recovered', 'failed', 'resumed')),
    value_text TEXT,
    error_code TEXT,
    manual INTEGER NOT NULL DEFAULT 0,
    attempts INTEGER NOT NULL DEFAULT 1,
    sent_count INTEGER NOT NULL DEFAULT 0,
    recipient_count INTEGER NOT NULL DEFAULT 0,
    rejected_user_ids_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_alert_events_alert ON alert_events(alert_id, created_at DESC);
```
- **JSON fields:** `value_json` and `filters_json` are read and written through `serde` structs with `deny_unknown_fields`, as AGENTS.md requires.
- **Deleting a card** deletes its alerts. The card editor's delete confirmation must say so ("يحذف تنبيهين على هذه البطاقة"), because the alternative, an alert that outlives its card, is a silent failure.
- **Cleanup:** the hourly task deletes `alert_events` older than 90 days.
- **Query logs:** `query_logs.source` needs `'alert'`, for the checks and the trial. SQLite cannot alter a `CHECK`, so this is the same rebuild that `schedule.md` already needs for `'schedule'`: do both in one migration, and add "تنبيه" beside "تقرير مجدول" in the query-log screen's source menu. Alert runs have no user.

### Routes
All admin-only, full `PUT`, no `PATCH`, `422 invalid_input` on bad input.

| Route | Does |
| --- | --- |
| `GET /admin/alerts` | Every alert with its state, last value, `next_check_at` and recipient count, for the list |
| `GET /admin/alerts/:id` | The alert, its recipients with their state, and its last 20 events |
| `POST /admin/alerts` | Create (`201`) |
| `PUT /admin/alerts/:id` | Full update, including `paused` (`200`) |
| `DELETE /admin/alerts/:id` | Delete with its events (`204`) |
| `POST /admin/alerts/:id/check` | Start a manual check (`202` with the result). It does not move `next_check_at`. |
| `POST /admin/alerts/test` | Body: an unsaved alert. Sends the sample email to the caller only (`202`). |
| `POST /admin/alerts/preview` | Body: an unsaved alert. Returns `{ "subject", "preheader", "html", "value" }` from the Rust code that sends. |
| `POST /admin/alerts/backtest` | Body: an unsaved card rule. Returns the 14 daily values. |
| `GET /admin/widgets/:id/alerts` | The alerts on one card, for the bell's menu |
| `GET /alerts/:id/leave`, `POST /alerts/:id/leave` | For a signed-in recipient: confirms and sets `left_at`. The email's "أوقف وصوله إليّ" and its `List-Unsubscribe` header point here. |

The dashboard route gains, for admins only, `alerts: { count, met, failed }` on each widget, so the bell's dot needs no request of its own.

The alert shape:

```jsonc
{ "id": 1, "widget_id": 41, "name": "الطلبات الملغاة اليوم فوق 50",
  "value": {}, "op": "gt", "limit": "50",
  "filters": { "period": ["today"] },
  "frequency": "hourly", "hour": null, "repeat": "once",
  "recipients": [1, 2, 3, 4, 5, 6], "paused": false,
  "state": "met", "state_since": "2026-12-06T19:00:00",
  "last_value": "57", "last_checked_at": "2026-12-06T20:00:00",
  "next_check_at": "2026-12-06T21:00:00" }
```

### Validation
Each rule returns `422 invalid_input` unless it names another code:
- The name is not empty. The limit is a number for `gt` and `lt`, and absent for `rows`.
- `rows` is accepted for table cards only; `value` names a numeric column of the card for any card that is not KPI-like.
- The period is a rolling preset (`today`, `7d`, `30d`, `90d`): two fixed dates are refused, because their number never changes.
- `hour` is present for daily alerts and only for them.
- There is at least one recipient, and at most 50. Every recipient is active and may open the folder, otherwise `422 alert_recipient_forbidden` (or the same code as the report's if the build merges the two).
- Every filter name belongs to the card's dashboard, and the values pass the run rules.
- At most 200 alerts per instance. A request over the cap: `409 conflict`.

### New error codes
Each needs its `errors.<code>` line in `ar.json`:
- `alert_column_missing`
- `alert_value_empty`
- `alert_recipient_forbidden`

The mail codes (`mail_not_configured`, `smtp_unavailable`, `smtp_auth_failed`, `smtp_recipient_rejected`) are `schedule.md`'s and are reused.

### Bounds
| What | Bound |
| --- | --- |
| Alerts per instance | 200 |
| Recipients per alert | 50 |
| Due alerts per tick | 10 |
| One email | 256 KB |
| Events kept | 90 days |
| Rows kept in the "rows appear" email | 5 rows, 4 columns |
| One trial | 14 runs |

### The import tool
Metabase alerts are the reason this item is on the plan (2.14.6). The migration tool should carry them across when it opens, and report what it cannot:
- **Condition "results exist"** becomes `op: rows` on the imported card.
- **A goal-line or progress-goal alert** becomes `gt` or `lt` with the goal as the limit, when the card carries a numeric goal; otherwise it is reported.
- **"Only send once"** becomes `repeat: once`; any other becomes `repeat: daily`, because Mijhar has no every-check option.
- **Schedule:** hourly and daily carry over (daily at its hour). Weekly, monthly, minutely and cron schedules have no equivalent and are imported as daily, and listed in the import report.
- **Recipients:** Metabase users whose email is a Mijhar user and who may open the folder carry over. Slack channels, webhooks and addresses that are not users are dropped, and each is listed in the report with the alert's name.
- **Imported alerts start paused** so a first import does not mail a hundred people at once; the report says how many were created paused.

The field names above are Metabase's behaviour as its documentation describes it; the tool's track must confirm them against the real export before building.

## Open questions
1. **Admins only.** Assumed yes. A viewer could be allowed to add only themselves to an existing alert, as the same question asks for reports.
2. **Recipients outside Mijhar.** Assumed no, as for reports.
3. **The period filter needs "اليوم".** The comp adds it to the alert's period chip, because the plan's own example ("الطلبات الملغاة اليوم فوق 50") needs it. `find.md`'s presets are 7, 30 and 90 days. If "اليوم" joins the dashboard's chip too, it changes that filter; if not, an alert may use a period its dashboard cannot show. This is the same question as the calendar presets in `schedule.md` (open question 4).
4. **A failed check emails nobody.** Assumed: the tree count, the list state, and the card's bell cover it. The risk is real: a person who does not open the list thinks silence means health. One email to the creator after three failed checks in a row would close it, as Metabase does, and cannot help when SMTP itself is the failure. The comp does not draw that email.
5. **No "recovered" email.** Assumed. Redash sends one on every change of state. A manager who was told a number crossed may want to be told it is back.
6. **No quiet hours.** An hourly alert checks all day and night. A "من 8 صباحاً إلى 10 مساءً" pair of selects would stop night-time mail; the comp leaves it out.
7. **Hourly is the smallest step.** Assumed. Checking every few minutes multiplies the load on the project's database.
8. **The trial may be left out of a first build.** It costs up to 14 queries a press. It is the part that makes picking a limit less blind, so the comp draws it; the number panel and the email preview stand without it.
9. **Strict comparison.** "فوق 50" is `> 50`, and the editor says so. "50 أو أكثر" would be a fourth option.
10. **Deleting a card deletes its alerts,** with a warning in the card editor. The alternative, keeping them in a failed state "البطاقة حُذفت", leaves broken rows that nobody owns.
11. **The riyal symbol in email** is written "ر.س", as `schedule.md` assumes.
12. **Rebuilding `query_logs`** is one migration for `'schedule'` and `'alert'`; it must be coordinated with `design-querylog` and the scheduled reports build.
13. **`lettre`** needs its approval line in section 3 once, for both features.

Note on the comp: the scrim is written as `backdrop-filter: brightness(.5)`, as in `find-comp.html`. The build uses the scrim token.
