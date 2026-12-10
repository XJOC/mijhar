# تقرير إغلاق: role-build-web

المسار: `track/role-build-web`. الهدف (الخطة 2.28): من دوره "يبني" في مجلد يرى أدوات البناء، ويرى كل قفل بجملته، ويكتب بطاقته بالمنشئ بلا SQL. بلا Rust ولا مكتبة.

## ما صار يعمل

كل إظهار من `can_build` ومن الأقفال التي يرسلها الخادم. ما هو للمدير وحده بقي له: SQL، والرابط العام، والتقارير، والتنبيهات، والمجلدات، والقواعد.

* **صفحة المجلد:** "تبني هنا"، و"لوحة جديدة"، و"…" على البلاطة، و"تشاهد هذا المجلد، ولا تبني فيه."، وعلامة البناء في القائمة الجانبية على المجلد الذي يبدأ منه البناء.
* **اللوحة:** "تعديل" أو قفله، وسطر القفل تحت العنوان، و"…" (ترتيب البطاقات، وإعادة التسمية، والنقل، والحذف) بأقفالها، وقفل البطاقة التي عليها تنبيه، ووضع الترتيب.
* **وضع التعديل:** الوصف، والتبويبات، والبطاقات (بوسمَي "عليها تنبيه" و"استعلام المدير")، و"إضافة بطاقة"، والفلاتر (المقفلة تُقرأ فقط، و"من استعلام" مقفل)، وحذف اللوحة.
* **محرر البطاقة لغير المدير:** المنشئ بلا SQL (والقاعدة من MySQL وMariaDB المتصفَّحة وحدها)، أو الشكل وحده لبطاقة SQL وبطاقة على قاعدة لا يتصفحها (مع تشغيل البطاقة المحفوظة وحذفها)، أو صفحة القفل.
* **النقل:** إلى أي مجلد يبني فيه، في أي مشروع.
* **"سؤال من هذا الجدول"** لمن يبني.

## أعطال كانت على `main` وأصلحتها

1. **قائمة بطاقات وضع التعديل تفصل بطاقة المنشئ عن سؤالها وتحذف استعلام صفوفها.** تغيير الحجم أو النقل من القائمة كان يرسل البطاقة بلا `builder` ولا `rows_sql`، والخادم يكتب ما يصله. يصيب المدير أيضاً (`features/editor/widgetList.ts`).
2. **"فتح في المحرر" في صفحة الصفوف** كان بلا `?dashboard=`، فيفتح "غير موجود".
3. **الجوال:** أسماء البطاقات تختفي في قائمة وضع التعديل، للمدير أيضاً.

## ما تغيّر، ملفاً ملفاً

كلها تحت `frontend/src`.

### العام
* `App.tsx`: مسارات المحرر خلف `BuildGuard`.
* `api/types.ts`: `can_build` و`lock` و`delete_lock` و`filters_locked` و`locked`، و`PreviewSource`، و`ValuesQuery.sql` اختياري.
* `components/icons.tsx`: علامة البناء.
* `features/admin/AdminGuard.tsx`: `BuildGuard` و`NotBuilder` بدل `AdminGuard`.
* `features/admin/dashboards/dashboardInput.ts`: لا يعيد استعلام قيم لم يصله نصه.
* `i18n/{ar,en}.json`: نصوص `lock.*` و`build.*`، وحذف `admin.forbidden` (لا يقرؤه شيء)، وكلمة واحدة للمدير: 11 رسالة عربية كانت تقول "المسؤول" صارت "المدير"، و"administrator" صارت "admin" في الإنجليزية.

### اللوحة (`features/dashboards`)
* `Lock.tsx` (جديد): سطر القفل وزر القفل بجملته.
* `DashboardHeader.tsx`: للمدير المشاركة والرابط العام والتقارير، ولمن يبني "تعديل" و"…"، وسطر القفل.
* `DashboardContent.tsx`: تعديل البطاقات والترتيب لمن يبني في لوحة غير مقفلة.
* `TabBoard.tsx` و`WidgetCard.tsx` و`WidgetHeader.tsx` و`CardMenu.tsx` و`CardStates.tsx` و`cardTools.ts`: قفل البطاقة مكان "تعديل"، وعلامة البناء على زر التعديل.
* `TabNotices.tsx`: التبويب الفارغ لمن يبني.
* `arrange/useArrangeEntry.ts`: الوضع لمن يملك تعديل اللوحة.
* `arrange/ArrangeMode.tsx`: تعليق.
* `filters.ts`: `filtersToSend`.
* `rows/RowsScreen.tsx`: رابط المحرر لمن يفتحه، بعنوانه الصحيح.

### التصفح والقائمة
* `browse/EditingScope.tsx` و`editing.ts`: التغيير لمن يبني، وتغييرات المجلدات للمدير، وفتح إعادة التسمية من صفحة اللوحة.
* `browse/dashboardMenu.ts` (جديد): بنود "…" وأقفالها.
* `browse/TileMenu.tsx` (جديد): قائمة البلاطة، تقرأ الأقفال حين تُفتح.
* `browse/RowMenu.tsx`: بند مقفل بجملته.
* `browse/DashboardTitleControls.tsx` و`DashboardTile.tsx` و`FolderGroup.tsx` و`FolderHead.tsx` و`FolderMapPage.tsx` و`folderMenu.ts` و`HomePage.tsx` و`HomeRecent.tsx` و`MapParts.tsx` و`ConfirmStrips.tsx`: `can_build` لكل مجلد بدل دور المدير.
* `browse/MoveDialog.tsx` و`MoveHost.tsx` و`moveModel.ts`: لا يُختار إلا مجلد يبني فيه.
* `workspace/FolderBranch.tsx` و`ProjectsTree.tsx` و`treeModel.ts`: علامة البناء، و`buildsSomewhere`.
* `explorer/TableAdminActions.tsx`: الأسماء للمدير، و"سؤال من هذا الجدول" لمن يبني.

### المحرر (`features/editor` و`features/builder`)
* `cardAccess.ts` (جديد): أي محرر تُفتح فيه البطاقة، وأي القواعد تُعرض.
* `closedPage.tsx` (جديد): صفحة من لا يبني وصفحة القفل.
* `RunBar.tsx` (جديد): التشغيل مكان كتلة SQL.
* `useCardRuns.ts` (جديد): ما يشغّله زر "تشغيل" في كل حالة.
* `DeleteCardGroup.tsx` و`DeleteDashboardSection.tsx` (جديدان): حذف البطاقة وحذف اللوحة.
* `WidgetEditorPage.tsx` و`WidgetEditor.tsx` و`SettingsColumn.tsx` و`NewCardFromTablePage.tsx` و`DashboardPick.tsx`: الحالات الثلاث.
* `useCardDraft.ts` و`useBuilderCard.ts` و`useBuilderPreview.ts` و`usePreview.ts` و`previewInput.ts` و`widgetInput.ts`: المعاينة بـ`builder` و`widget_id`، والحفظ بلا SQL.
* `BuilderQueryPanel.tsx` و`BuilderSide.tsx` و`PreviewArea.tsx` و`PreviewCard.tsx`: أجزاء مشتركة وجمل بلا "استعلام".
* `DashboardEditorPage.tsx` و`WidgetsSection.tsx` و`CardList.tsx` و`WidgetRow.tsx` و`widgetList.ts` و`DeleteTabPanel.tsx` و`TextEditorPage.tsx` و`DescriptionSection.tsx`: وضع التعديل لمن يبني.
* `FiltersSection.tsx` و`FilterWorkbench.tsx` و`FilterList.tsx` و`FilterRow.tsx` و`ValuesSource.tsx` و`Segmented.tsx` و`filterInput.ts` و`useFilterDrafts.ts`: الفلتر المقفل يُقرأ ويعود كما حُفظ.
* `builder/{BuilderContext,QuestionPanel,StepData}.tsx` و`previewSql.ts` و`useValueSuggestions.ts`: العمود المحسوب للقراءة، واقتراح القيم بتعريف.

### الاختبارات
* جديدة: `dashboards/DashboardRoles.test.tsx`، و`browse/roles.test.tsx`، و`editor/builderRoles.test.tsx`.
* معدّلة للحقول الجديدة أو لتسجيل دخول المدير: `cardIndex`، و`DashboardScreen`، و`DashboardTabs`، و`RowsScreen`، و`cardTools`، و`mounted`، و`QuestionPanel`، و`BuilderQueryPanel`، و`PreviewCard`، و`ValuesPreview`، و`ValuesQueryEditor`، و`WidgetEditorPage`، و`DashboardEditorTabs`، و`TextEditorPage`، و`DescriptionSection`، و`widgetList`.

## الأداء

| الحزمة الأولى | `main` (48ddffc، وفيه `role-web`) | بعد هذا المسار |
| --- | --- | --- |
| JavaScript | 439,567 بايت (146,984 مضغوطة) | 441,014 (147,652) |
| الكل، ومعه CSS | 543,218 (164,705) | 544,926 (165,412) |

* فتح لوحة لمن يبني: `auth/me` و`dashboards/:id` و`settings` و`workspace/tree` وتشغيل البطاقات، وهي طلبات المشاهد نفسها. لا `/admin/*` ولا طلب أقفال.
* "…" على البلاطة: طلب `?peek=1` واحد حين تُفتح لغير المدير، وصفر للمدير.
* المحرر: الفهرس والأسماء طلب لكل قاعدة كما كان، وبطاقة الشكل وحده لا تطلبهما.

## الدمج مع `role-web`

ثلاثة تعارضات: سطرا `docs/progress.md` أُبقيا معاً، و`build` في `components/icons.tsx` رسمه المساران من الصفحة المرجعية نفسها فبقي واحد، و`admin.forbidden` في `ar.json` أعاد `role-web` صياغته وهو لم يعد يُقرأ فحُذف. التشغيل الحي أدناه جرى قبل دمج `role-web` (واجهة فقط، ولم يتغير الخادم).

## نتائج الفحوص (البند د)

| الفحص | النتيجة |
| --- | --- |
| `just check` | نجح بعد دمج `main` (48ddffc): 1512 اختبار Rust، و1715 اختبار واجهة (220 ملفاً)، و`fmt` و`clippy -D warnings` و`typecheck` و`lint` و`build` و`check-rules` |
| `just mem` و`just test-db` | لم يُشغَّلا: المسار لا يمس مسار الاستعلام ولا المحرك |
| كاشف Impeccable | لم يُشغَّل |

## ما جُرّب في متصفح حقيقي

Chromium بلا واجهة، خادم على 8223 بمخزن مؤقت، وVite على 5262، وMySQL 8.4 مؤقتة على 33553، ببيانات وهمية. بلا طلب فاشل ولا خطأ في الـconsole. الصور في `docs/reports/role-build-web/`.

* **من يبني:** أنشأ لوحة وبطاقة بالمنشئ وعدّلها وغيّر حجمها من القائمة وبقيت بطاقة منشئ، وأضاف نصاً، وبطاقة من مستعرض الجداول، وفلتراً جديداً على لوحة فلترها مقفل، ووصفاً، وقسّم إلى تبويبات، ونقل لوحة وأعاد تسميتها وحذفها، وحفظ شكل بطاقة SQL وبطاقة على قاعدة لا يتصفحها، ورأى اقتراح القيم.
* **الأقفال:** لوحة لها رابط عام، وبطاقة ولوحة عليهما تنبيه، وتبويب لا تُحذف بطاقاته، ومن لا يتصفح أي قاعدة.
* **المشاهد** لا يرى تعديلاً ولا "…" ولا قفلاً. **المدير** يرى ما كان يراه.
* 1440 و390، وبالوضعين.

**لم يُجرَّب حياً:** قفل التقرير المجدول (يغطيه اختبار)، وقاعدة بطاقة لها `rows_sql`، وMariaDB، وقارئ الشاشة.

## قرارات وافتراضات

1. "إعادة تسمية" في "…" اللوحة وقسم "حذف اللوحة" في وضع التعديل صارا للمدير أيضاً، لأن التصميم يرسمهما.
2. قاعدة بطاقة المنشئ لمن يبني على جهة "السؤال" كما في الصفحة المرجعية، وللمدير على "العرض" كما كانت.
3. بطاقة "الشكل وحده" تُعاينها البطاقة المحفوظة (`/widgets/:id/run`).
4. فلتر قيمه من استعلام مقفل كله على غير المدير ولو كان `filters_locked` خطأ، وهي قاعدة الخادم.
5. على الجوال لا زر "تعديل" في رأس اللوحة (كما كان وكما في التصميم).
6. زرّا تعديل اللوحة والبطاقة صارا بعلامة البناء للجميع، لأن التصميم يجعلها علامة واحدة أينما ظهرت.

## أسئلة مفتوحة

1. **إضافة بطاقة من الجوال تنتظر زر "جديد"** (لم يُبنَ على `main` بعد): من يبني من جواله يعدّل البطاقات من "⋯" وينشئ اللوحات من صفحة المجلد، ولا طريق له إلى "إضافة بطاقة". حين يُبنى الزر يُظهر لمن يبني.
2. الخادم لا يرسل اسم القاعدة التي لا يتصفحها، فالجملة تقول "قاعدتها" لا اسمها.
3. الصفحة المرجعية تكتب "لها رابط عام" تحت بلاطة اللوحة لمن يبني، والشجرة لا تحمل ذلك.
4. بطاقة لها `rows_sql` والنقر عليها مطفأ: لا تعرف الواجهة أن لها استعلام صفوف، فلا تقفل اختيار القاعدة، ويرد الخادم `edit_locked` عند الحفظ.
5. أدوات بطاقة المؤشر تظهر بالتحويم، فقفلها مثلها على الحاسوب.
6. `api/types.ts` فوق 350 سطراً (كان كذلك قبل المسار).
