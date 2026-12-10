# Written roles: rules, screens and needs

> Superseded in part by PROJECT_PLAN 2.32 (2026-12-10): there are no personal grants, no page of one person's permissions and no ready viewer role, and a role that uses a database writes SQL on it. `DESIGN.md` (Roles) holds the rules as built.

Reference page: `docs/design/roles-comp.html`. Serve this folder and open it (`python3 -m http.server 8224 --bind 127.0.0.1`). The bar at the bottom is a design tool, not part of the product: it picks who is looking (admin, builder, builder with no database, viewer), the screen, the data (three projects, no roles yet, one project, twenty projects, a hundred roles), the state and the theme. The same choices are query parameters, and `clean=1` hides the bar. All data is invented sample data.

Status: the design for PROJECT_PLAN 2.28 as changed by 2.31. The product rules are in the plan (section 7 items 16 and 17, section 8) and in `docs/tracks/design-roles.md`; this file does not restate or reopen them. The visual rules are copied into `DESIGN.md` (Roles). The API notes at the end are proposals for the manager.

## The layout: the sheet of what is granted

A role is read and written on one folder tree, with databases in a short list of their own beside it.

- The tree opens on **"ما يمنحه"**: only the branches the role grants. **"كل المجلدات"** shows every folder in the same order, with the same controls, to add a grant. It is a filter, not a mode.
- A grant is **said once**. The granted folder carries the choice; everything under it reads as inherited and stays quiet. Only builds light up.
- The same tree reads one person's access, with the source of each grant.

Three layouts were dealt (`concept-seed --scope surface --mode operate`, seven grounded structures): two panes (tree, then the chosen folder), an editor beside a live copy of the holder's sidebar, and this sheet. Measured with twenty projects on two tasks:

| | Write "sales: sees one project, builds in one folder" | Find why a person sees a folder |
| --- | --- | --- |
| Two panes | Levels are read one folder at a time, so a build under an inherited view stays hidden until that folder is selected | The folder's place must be known before it can be selected |
| Sidebar copy | Every folder name is written twice on one screen, which the one-list rule forbids | The source must be drawn inside the copy, which makes it a second editor |
| **Sheet** | Name, level on the project, open it, level on the folder, one database, save. The "granted" view then holds exactly that project | Choose the person, type the folder's name, read the path with the granting folder underlined |

On a phone the sheet is one column; two panes would become a drill-down and the copy a hidden tab.

## Screens

| Screen | Route | Notes |
| --- | --- | --- |
| Roles | `/settings/roles` | In the sidebar's settings pages, after "الأشخاص" |
| Role editor | `/settings/roles/new`, `/settings/roles/:id` | |
| People | `/settings/people` | Existing screen; the role select gains the written roles |
| One person's permissions | `/settings/permissions?user=` | Existing route, renamed "صلاحيات الأشخاص" so it is not confused with "الأدوار" |

## Roles list

- Header: "الأدوار", one line on what a role decides, and the primary "دور جديد". At 100 roles the button is off beside "بلغت 100 دور. احذف دوراً لتكتب آخر."
- Two groups: **"أدوارك"** (written, by name, "6 من 100") and **"جاهزة"** (مدير, مشاهد, with a lock; "لا تُعدَّل ولا تُحذف").
- A row is two lines, not a table row: the name (600), then **the role sentence**; at inline-end the holder count with their first names, and edit and delete. The whole row opens the editor.
- Delete never opens a modal. With no holders: a strip under the row, "حذف دور «…» نهائياً؟ لا أحد له هذا الدور", a danger button and "إلغاء" (focus). With holders it is refused in the same place: why, and each holder with email, a "معطّل" tag when disabled, and "غيّر دوره" to their row on the people screen. A `409 role_in_use` that arrives after the strip opened shows the same strip.
- States: skeleton rows; error with retry; no written roles yet (what a role is for, one example, "اكتب أول دور"); data.

## The role sentence

One sentence says what a role (or a person) can do, in three parts: **views**, **builds**, **browses**.

- Views names the highest granted folders: "يشاهد مشروع «المتجر الإلكتروني» وكل ما تحته", two by name ("«أ» و«ب» وما تحتهما"), three or more by count.
- Builds: "يبني في «المبيعات» وما تحته", two by name, more by count.
- Browses: one or two databases by name, more by count.
- In the editor and on the person screen it is a seamed strip of three cells (eye, build mark, table). In lists and under a role select it is one line, and a folder both viewed and built is named once.
- Builds without any database: the third cell takes a warn triangle, "لا يتصفح أي قاعدة، فلا ينشئ بطاقات".

## Role editor

- **Header:** breadcrumb, the name as a 22px field with "12/60", "إلغاء" and "حفظ الدور". The names "مدير", "مشاهد", "admin" and "viewer" are refused, as is a taken name. Save is off only while the name is missing or wrong, and primary only when there is a change.
- **In view while scrolling:** on desktop the header, the sentence and the warning below stick to the top. On phones the buttons are in a sticky bottom bar that also carries the loss.
- **Loss warning:** when a save would take something from people who hold the role: "عند الحفظ يفقد 3 أشخاص: رؤية «المخزون» والبناء في «المبيعات». ما زيد لأحدهم بنفسه يبقى له."
- **Leaving with a draft** asks "تجاهل التعديلات التي لم تُحفظ في هذا الدور؟" with "تجاهلها" and "ابقَ هنا".
- **Tree:** a search field and the "ما يمنحه | كل المجلدات" switch. Projects are the tinted rows with a monogram; folders indent with one guide line per level. A folder with granted descendants starts open.
- **Level control**, per folder:

  | The folder | Control |
  | --- | --- |
  | Nothing above it is granted | "لا \| يشاهد \| يبني" |
  | A folder above it is viewed | "يشاهد \| يبني", the view quiet (it cannot be lowered; its title names the folder it comes from) |
  | A folder above it is built | A still "يبني" mark |

- A granted folder with folders under it says "ويشمل 10 مجلدات تحته، وما يُنشأ لاحقاً". A folder above a grant says "يرى اسمه فقط". A row whose grant is removed stays on screen until save.
- The foot always says "المنحة على مجلد تشمل كل ما تحته، ومنه ما يُنشأ لاحقاً.", and in "ما يمنحه" how many projects are outside the role.
- **Databases ("تصفح الجداول"):** one switch per database, with its engine. Independent of folders. The warning of the sentence repeats under the list.
- **Beside the tree:** the holders (links to their permissions), and four lines on what building allows and does not.
- States: skeleton; error ("لم تصل المجلدات وقواعد البيانات") with retry; a new role (every project, collapsed, nothing granted); a role that grants nothing in "ما يمنحه"; data.

## People

The role select has two groups, "جاهزة" and "أدوارك". On the add form the chosen role's sentence sits under the fields. In the table a change saves at once, as today, with "صار دوره «…»، ويسري من طلبه التالي." and "تراجع" in the row; "ما يراه" opens the person's permissions. A failed roles list leaves the two ready roles and an error with retry.

## One person's permissions

- The person, their role ("افتح الدور", "غيّر دوره"), then the sentence of what they end up with.
- **Folders:** a tree of grant points and the folders above them, nothing else. Each granted folder shows its level and its source: **"من دوره"** (filled tag) or **"زيادة له"** (outlined tag with a plus, and "إزالة"), and "وكل ما تحته (10)". Folders under a grant are not listed: the grant already said it.
- An extra that adds nothing (the role already covers it) shows once, as the role's, with "وزيادته هنا لا تضيف شيئاً" and "إزالتها".
- **"زده مجلداً"** opens a tree of checkboxes. A folder already seen is ticked, fixed, and its children are not listed. Extras are for viewing; there is no build choice.
- **The search answers "why".** Typing a folder name replaces the tree with the matches, each with its path, the granting folder underlined, and one sentence: "منحة دور «قسم المبيعات» على «المبيعات»، وتشمل ما تحته." A folder they do not see says so, with "زده".
- **Databases:** "من دوره", or a switch for the extra grant.
- Extras save at once, with a status line and "تراجع".
- States: no person chosen; skeleton; error with retry (nothing partial is shown); an admin (no extras, "يرى كل شيء"); a person with no grants; data.

## What a builder sees

One glyph, the build mark (the pencil on a square), means "builds here" everywhere: the level control, the sidebar (on the folder where building starts), the folder head ("تبني هنا") and the edit buttons.

- **"جديد"** shows for anyone who builds somewhere: "لوحة جديدة" (in the open folder when they build there, else it asks which of their folders), and on a dashboard "بطاقة في هذه اللوحة". No "مجلد جديد".
- **Folder page:** subfolders, then dashboards. "لوحة جديدة" and the tiles' "…" only where they build. A folder they only view says "تشاهد هذا المجلد، ولا تبني فيه." A folder they only pass through shows its name and the way down.
- **Dashboard:** "تعديل" and "…" ("ترتيب البطاقات", rename, move, delete); on a card, edit, refresh and download.
- **Edit mode:** the filters (a list from a query is locked), tabs, cards, "إضافة بطاقة" (builder card, text, heading), delete.
- **Arrange** is the mode of `arrange.md`, unchanged: SQL cards move and resize like any card.
- **Card editor:** the builder only. No SQL block, no "تحرير SQL", no rows source, no new computed column. The database select lists what they browse.
- **A builder card on a database they do not browse:** the display groups only, with "تغيير سؤال هذه البطاقة يتطلب تصفح قاعدة «…». تغيّر عنوانها وشكلها وحجمها، أو تحذفها."
- **An SQL card:** type, columns, size, title, delete, with "استعلام هذه البطاقة كتبه المدير، فلا يظهر لك ولا يُعدَّل."
- **Builds but browses nothing:** every "builder card" entry is off with "لا تتصفح أي قاعدة بيانات، فلا تنشئ بطاقة بالمنشئ."

### Locks

Each lock is a lock glyph and one sentence, where the control would be. It is never silent and never only a missing button.

| Lock | Where | Sentence |
| --- | --- | --- |
| Public link | Under the dashboard title; "تعديل" and the "…" items | "لوحة مقفلة لأن لها رابطاً عاماً: ما يتغير فيها يراه من ليس له حساب. تعديلها للمدير وحده." |
| Alert on a card | In place of the card's edit; edit row; arrange | "بطاقة مقفلة لأن عليها تنبيهاً: تعديلها يغيّر ما يصل مستلميه. تعديلها وحذفها للمدير وحده." |
| Delete a dashboard | The "…" item and the edit mode's delete section | "لا تُحذف:" then "لها رابط عام." / "إحدى بطاقاتها عليها تنبيه." / "لها تقرير مجدول." and "اطلب من المدير." |
| Values from a query | The filter source control | "قيم الفلتر من استعلام يضبطها المدير، لأنها SQL." |

## Phones

The tree keeps one row per folder: name and a smaller level control on one line, 12px per level of indent. Search and the view switch stack above it, databases and holders below. Card tools collapse behind "⋯" (`DESIGN.md`), pickers and menus are bottom sheets, and targets are 40px or more.

## API and store needs (proposal)

The contract in PROJECT_PLAN section 8 covers the screens: `/admin/roles`, `role_id` on users, `from_role` on `/admin/permissions`, `can_build` in the tree, `can_build`, `lock`, `delete_lock` and card `locked` on a dashboard. No new table or route is needed. What the screens still ask of it:

1. **Holders by name** come from `GET /admin/users` (`role_id`); `/admin/roles` needs only its count.
2. **Menus on folder pages** need the locks before they are used. The menu reads `GET /dashboards/:id?peek=1` when it opens and shows skeleton rows until it answers. No lock in the tree.
3. **Reserved names:** the server should refuse "مدير", "مشاهد", "admin" and "viewer" with `409 conflict`; the database's unique index cannot know the ready roles.
4. **Moving a dashboard:** the track says between folders of the same project; section 8 only asks that the person builds in the target. The screen offers the same project. The manager should settle which the server enforces.
5. **Arranging a dashboard with an alert card:** the screen keeps that card where it is. Section 8 says arranging follows the dashboard's lock only, and the request carries every card of the tab. The server needs a rule: accept a locked card's unchanged place only, or accept any.
6. **Rights in one place.** The browser repeats rules the server owns and will drift once roles exist: `features/mail/recipients.ts` (`eligibility`, with `useEligibility.ts` asking each viewer's permissions) should ask the server who may open a card; `browse/EditingScope.tsx`, `dashboards/DashboardContent.tsx`, `dashboards/rows/RowsScreen.tsx`, `dashboards/ValueListFilter.tsx`, `explorer/TableAdminActions.tsx` and `browse/HomePage.tsx` test `role === 'admin'` where they must read `can_build` (from the tree or the dashboard) instead.

## Not designed

- A role copied from another role, and bulk role change from the roles list: not asked.
- The admin's card editors and the arrange mode: unchanged (`editor-comp.html`, `builder-comp.html`, `arrange.md`); the comp links to the editors.
