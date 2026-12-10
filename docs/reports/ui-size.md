# تقرير مسار ui-size: أوضح وأكبر، والإعدادات في الشريط العلوي

2026-12-10. مسار واجهة فقط: لا Rust، ولا تغيير في قاعدة التخزين ولا في شكل أي طلب، ولا مكتبة جديدة.

## ما صار

1. كبرت المقاسات كلها من `styles/tokens.css`، وصارت ارتفاعات التحكمات رموزاً فيه. `--fs` لم يتغير.
2. زر «الإعدادات» (ترس باسم مقروء) في الشريط العلوي بجانب زر الحساب، للمدير. اتسع الشريط له عند 390 فلم يلزم وضعه في قائمة الحساب.
3. في صفحات `/settings/*` تعرض القائمة الجانبية بنود الإعدادات وحدها، وفي رأسها «العودة إلى الرئيسية»، وكذلك درج الجوال. خارجها لا ذكر للإعدادات في القائمة.

## المقاسات

مقاسات النص اسمية، وبين القوسين ما يُرسم فعلاً بعد معامل الخط 1.1.

| العنصر | قبل | بعد |
|---|---|---|
| نص التحكمات والقائمة والجداول | 14 (15.4) | 15 (16.5) |
| النص الرمادي الصغير | 13 (14.3) | 14 (15.4) |
| أصغر نص | 12 (13.2) | 13 (14.3) |
| عنوان البطاقة والبلاطة | 14 (15.4) | 16 (17.6) |
| النص الجاري | 15 (16.5) | 16 (17.6) |
| عنوان القسم | 16 (17.6) | 18 (19.8) |
| عنوان الصفحة | 22 (24.2) | 26 (28.6) |
| الرقم الكبير (وعلى الجوال) | 26 (22) | 30 (24) |
| أرقام الجداول والكود (والأعداد الصغيرة) | 13 (12) | 14 (13) |
| صف القائمة (وعلى الجوال) | 32 (40)، وزن 400 | 36 (44)، وزن 500 |
| الأيقونات (إجراءات البطاقة، الأسهم) | 16 (15، 14) | 18 (16، 16) |
| حرف المشروع | 22 | 24 |
| الشريط العلوي (وعلى الجوال) | 48 (52) | 56 (52) |
| الأزرار وزر الحساب | 32 و28 | 36 |
| الحقول وشرائح الفلاتر | 36 | 40 |
| خيارات المفاتيح المقطعية وإجراءات البطاقة | 28 و26 | 32 و28 |
| شعار الجهة | 28 | 32 |
| صف اللوحة | 174 | 192 |
| الرمادي في الوضع الداكن (تباينه على البطاقة) | `#8d949e` (5.76) | `#9aa1ab` (6.76) |

## على ماذا بُني الاختيار

- [إرشادات Apple للواجهات من اليمين](https://developer.apple.com/design/human-interface-guidelines/right-to-left): العربية قد تحتاج نحو نقطتين زيادة لتتوازن مع اللاتينية الكبيرة.
- Primer من GitHub (مصدر `primer/react` و`primer/primitives`): تحكم 32 متوسط و40 كبير، ونص 14.
- مرجع Impeccable لشاشات العمل: سلم ثابت بنسبة صغيرة بين الدرجات.

أدوات العمل اللاتينية تقف غالباً عند 14 وصف 32. مِجهَر عربي أولاً وخط Alyamama يُرسم صغيراً، فاخترت درجة أعلى: 16.5 مرسومة وصف 36.

## ما انحشر مع الكبر وأُصلح

- بطاقة التقدم كانت تفيض قبل المسار (5 إلى 11px وسطر النسبة مقطوع). صار الرقم و«من الهدف» في سطر واحد، وتحت 250px ينتقل الهدف إلى السطر السفلي. بلا فيض الآن.
- عناوين البطاقات تلتف إلى سطر ثان بدل القص (كانت «المبيعات حسب القناة» مقصوصة عند 1280 قبل المسار).
- على الجوال يكبر صف اللوحة الذي فيه بطاقة أرقام مع كلامها. الرسوم والجداول لا تمد صفاً.
- عناوين بلاطات التصفح على سطرين.
- سجل الاستعلامات: عمودا «التشغيلات» و«المدة» كانا ينقصان، وعمود الشريط الصغير يضيق حين تضيق القائمة.
- خريطة ترتيب البطاقات: صف 48 بدل 40 ليتسع سطرا العنوان.
- ترويسة اللوحة على الجوال: زر «…» التف إلى سطر ثان، فأُخفي سهم «تصدير» على الجوال وصغرت المسافة.
- الإزاحات المحسوبة على ارتفاع الشريط القديم (البحث، لوحة المنشئ، معاينات التقارير والتنبيهات)، وخط الرسوم، وحد رسم الخط تحت الرقم.

## قرارات زائدة على نص المسار

- **صف اللوحة 192:** بدونه لا يتسع مؤشر بمقارنة على سطرين. البطاقة ذات الصفين صارت 385 بدل 349.
- **عرض القائمة بقي 240 (و228):** جربت 256 فظهر تمرير أفقي جديد (18px) في جدول اللوحة عند 1440.
- **ترس بدل المنزلقين،** وأيقونة لكل بند إعدادات (واحدة جديدة للهوية).
- **الرمادي الفاتح لم يتغير** (5.78 على الأبيض): بريد التنبيهات ينسخه حرفياً في `crates/bi-server/src/mail/frame.rs`.
- **الإنجليزية:** `of goal` و`Left` بدل `of the goal` و`Remaining` ليتسع الطرفان في سطر.
- **عيب سابق أُصلح:** آخر حرف في عنوان اللوحة كان يلتصق بأول «ترتيب البطاقات».
- **صفحة PDF لم تتغير:** صفها 174 ومقاساتها كما هي.

## الفحوص (بعد `git merge main`)

| الفحص | النتيجة |
|---|---|
| `just check` | نجح: check-rules مع اختباره الذاتي، وfmt، وclippy `-D warnings`، و1641 اختبار Rust (لا متجاهل)، وtypecheck وlint، و1920 اختبار واجهة في 251 ملفاً، وbuild |
| `just mem` و`just test-db` | لم يُشغَّلا: لا Rust ولا مسار استعلام |
| كاشف impeccable | بلا ملاحظات على ملفات tsx وcss المعدلة (فحص نصي، لا يقيس التباين) |
| فيض المحتوى (قياس آلي في المتصفح عند 1440 و1280 و390) | لا بطاقة تقص محتواها أو تمرره، عدا الجداول كما كانت |

القرص كان بين 3 و6 GB، فبُني Rust بلا debug info ولا incremental. والمجلد المشترك `mijhar-wt/target` أزاله غيري أثناء العمل، فأعيد بناؤه كاملاً.

## حجم الحزمة الأولى

كل ما يرجع إليه `index.html` من JS وCSS ومعه ملف العربية.

| | بلا ضغط | gzip |
|---|---|---|
| قبل | 749,981 | 213,967 |
| بعد المسار | 752,450 | 214,593 |
| بعد دمج `main` | 752,669 | 214,673 |

زيادة المسار 2,469 بايت (626 مضغوطة): رسم أيقونتين وأصناف جديدة.

## ما لم يُتحقق وأسئلة مفتوحة

- كل الصور من Chromium بلا شاشة: لا جهاز حقيقي، ولا لمس، ولا Safari أو Firefox، ولا تكبير المتصفح.
- لم تُرسم صفحة الصفوف خلف علامة (البطاقات الوهمية بلا مصدر صفوف)، ولا محررا التنبيه والتقرير (البريد غير مضبوط في المخزن المؤقت).
- معاينة الهوية تمرر داخلياً 33px عند 1440x900 ولم تكن. وعمود إعدادات محرر البطاقة يمرر أكثر قليلاً من قبل.
- الجداول تمرر أفقياً كما كانت تماماً (2px عند 1440، و162px عند 1280).
- خارج ملفات المسار وصار قديماً: `docs/design/*.md` (منها `navigation.md` الذي يضع الإعدادات في القائمة)، و`.impeccable/design.json`.
- سؤال: هل تُكبَّر صفحة PDF أيضاً في مسار لاحق؟

## الملفات

المسارات تحت `frontend/src/`.

| الملف | ما تغيّر |
|---|---|
| `styles/tokens.css` | سلم النص، ورموز ارتفاعات التحكمات، وصف اللوحة، والرمادي الداكن |
| `components/AppLayout.tsx` | ارتفاع الشريط العلوي من رمزه |
| `components/icons.tsx` | المقاس 18، والترس، وأيقونة الهوية |
| `components/ChartTypeIcon.tsx` | المقاس 18 |
| `components/DataTable.tsx` | ارتفاع الترويسة وتقديره الأول |
| `features/workspace/TopBar.tsx` | زر الإعدادات |
| `features/workspace/TopBar.test.tsx` | جديد: الزر للمدير وحده وحالته |
| `features/workspace/Sidebar.tsx` | وضع الإعدادات ورابط العودة |
| `features/workspace/Sidebar.test.tsx` | جديد: الوضعان وغير المدير |
| `features/workspace/SettingsGroup.tsx` | حُذف، وحل محله `SettingsMenu.tsx` |
| `features/workspace/SettingsMenu.tsx` | قائمة صفحات الإعدادات بأيقوناتها |
| `features/workspace/SettingsMenu.test.tsx` | بدل اختبار `SettingsGroup` |
| `features/workspace/settingsPages.ts` | أيقونة كل بند، و`isSettingsPath` |
| `features/workspace/navStyles.ts` | ارتفاع الصفوف وأوزانها |
| `features/workspace/TreeRows.tsx` | موضع خط الأثر في الصف الأعلى |
| `features/workspace/FolderBranch.tsx` | اسم اللوحة المقصوص يظهر بالمرور |
| `features/workspace/ProjectsTree.tsx` | زر «مشروع جديد» |
| `features/workspace/Monogram.tsx` | حرف المشروع |
| `features/workspace/AccountMenu.tsx` | زر الحساب 36 |
| `features/workspace/DatabasesLink.tsx` | مقاس الأيقونة الافتراضي |
| `features/identity/BrandLockup.tsx` | الشعار والعلامة |
| `features/find/Search.tsx` | حقل البحث |
| `features/find/SearchDialog.tsx` | موضع الحوار تحت الشريط |
| `features/dashboards/grid.ts` | `growsOnPhone`، وخيار `fit` بدل `fitText` |
| `features/dashboards/grid.test.ts` | البطاقات التي تكبر على الجوال |
| `features/dashboards/TabBoard.tsx` | يمرر `fit` |
| `features/public/PublicBoard.tsx` | يمرر `fit` |
| `features/dashboards/WidgetCard.tsx` | بطاقة الرسم لا تمد صفها على الجوال، وسطر الوقت |
| `features/dashboards/WidgetHeader.tsx` | العنوان على سطرين، وارتفاع الترويسة |
| `features/dashboards/DashboardHeader.tsx` | أزرار الترويسة على الجوال |
| `features/export/ExportPanel.tsx` | سهم «تصدير» مخفي على الجوال |
| `features/dashboards/charts/ProgressCard.tsx` | الرقم والهدف في سطر، والهدف في الأسفل حين تضيق |
| `features/dashboards/charts/kpiParts.tsx` | الرقم يترك مكاناً لما بجانبه |
| `features/dashboards/charts/FunnelChart.tsx` | مقاس السهمين |
| `features/dashboards/charts/theme.ts` | خط محاور الرسوم 13 |
| `features/dashboards/charts/trend.ts` | ارتفاع كتلة الرقم 72 |
| `features/dashboards/charts/trend.test.ts` | القيمة الجديدة |
| `features/dashboards/arrange/BoardMap.tsx` | صف الخريطة 48 |
| `features/dashboards/arrange/ArrangeChrome.tsx` | المسافة بين العنوان واسم الوضع |
| `features/browse/DashboardTile.tsx` | اسم اللوحة بمقاس عنوان البطاقة وعلى سطرين |
| `features/admin/querylog/GroupRow.tsx` | أعمدة سجل الاستعلامات |
| `features/admin/querylog/RunStrip.tsx` | الشريط يضيق مع القائمة |
| `features/admin/alerts/AlertTable.tsx` | `text-figure-lg` بدل مقاس مكتوب |
| `features/admin/alerts/AlertsPage.tsx` | ارتفاع اللوحة الجانبية من رمز الشريط |
| `features/admin/reports/ReportsPage.tsx` | مثله |
| `features/admin/reports/ReportPreviewColumn.tsx` | مثله |
| `features/builder/Panel.tsx` | حد اللوحة الأعلى تحت الشريط |
| `features/builder/ui.tsx` | مقاس أيقونة مرسومة |
| `features/editor/useRowUnit.ts` | وحدة صف المعاينة 192 |
| `features/editor/TextEditorWriter.tsx` | أزرار شريط النص مربعة |
| `features/export/pdf/geometry.ts` | تعليق: صف الورقة مستقل عن صف الشاشة |
| `features/public/PublicShell.tsx` | ترويسة الرابط العام بارتفاع الشريط |
| `i18n/en.json` | نصا بطاقة التقدم |
| `DESIGN.md` | المقاسات، والشريط العلوي، والقائمة الجانبية |

الملفات التالية تغيّر فيها صنف الارتفاع أو مقاس الأيقونة فقط:

- `components`: Breadcrumbs, Button, DataTable.test, Popover, ShowColumnButton, ToastHost, form, tableStyles
- `features/admin`: EditorHeader
- `features/admin/alerts`: AlertInspector, EventList, FiltersGroup, GroupShell, NumberNow, NumberPanel, ProblemBlock
- `features/admin/identity`: ColorField, NameStep, Step, ui
- `features/admin/links`: LinkRow, PublicLinksPage
- `features/admin/querylog`: CardsTable, DetailParts, FilterBar, FilterChip, LogStates, RecentRuns, RunDetail, RunsTable
- `features/admin/reports`: CardsGroup, PeriodField, ReportInspector, ReportProblemBlock, TimingGroup
- `features/admin/roles`: FolderName, LevelControl, LevelWord, PersonMark, RoleEditor, RoleHeader, RoleListRow, RolesPage, SearchField, SideColumn, ViewSwitch
- `features/admin/users`: PasswordDialog, RoleGives
- `features/auth`: SetupPage, authUi
- `features/browse`: DashboardTitleControls, FolderGroup, FolderHead, FolderMapPage, HomeRecent, MapParts, MoveDialog, NameForm, RenameFolder, RowMenu, StarButton
- `features/builder`: ColumnsPanel, JoinPanels, Options, Pill, StepData, SuggestedValues, TablePanel, ValueEditors
- `features/dashboards`: AlertBell, AlertRows, CardMenu, CardReceipt, DashboardSkeleton, DownloadMenu, FilterField, Lock, MarkMenu, PeriodChip, ReportsMenuItem, ReportsMenuRows, TabNotices, TabStrip, TextCards, ValueChosen, ValueListFilter, ValueNotes, ValueRows, filterChip, toolStyles
- `features/dashboards/arrange`: ArrangePanel, CardOverlay
- `features/dashboards/share`: PublicTag, ShareCreate, ShareList, ShareReady
- `features/editor`: BuilderQueryPanel, BuilderSide, CardList, ComboColumns, DashboardPick, DeleteTabPanel, EditorTabStrip, PreviewBoard, Segmented, TabMenu, TextEditorSettings, TypeTiles, ViewerLook, WidgetRow, WidgetsSection, columnControls, fieldControls
- `features/explorer`: FilterBadge, LazyLabelsPanel
- `features/export`: ReceiptStrip, Segmented
- `features/mail`: CountSegments, DateValueEditor, EmailFrame, EmailPreview, MessageShell, RecipientsPicker
- `features/public`: FilterChips, PublicStates
- `features/workspace`: Favorites, FilterField, ThemeChoice
- `features/workspace/data`: DatabasesPage

## الصور

في `docs/reports/ui-size/` أزواج `<الشاشة>-before.png` و`<الشاشة>-after.png` بالبيانات الوهمية نفسها (مخزن مؤقت وحاوية MariaDB خاصة حُذفا بعدها، المنفذان 8252 و5292).
