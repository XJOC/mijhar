# الاختبارات التي تغيّر عقدها

المقارنة مع `main`. المسارات تحت `frontend/src/features/` ما لم يبدأ السطر بمجلد آخر من `frontend/src/` أو من `crates/`. كل سطر: الملف، ما يثبته الآن، ولماذا سقط القديم. ملفات الاختبار الجديدة الأخرى والتعديلات الشكلية (أصناف التنسيق وقيم الألوان) لا تُسرد كلها.

## اللوحة وتعديلها
- `dashboards/WidgetHeader.test.tsx`: «كبّر» والقائمة ظاهران دائماً، والبلاطة الضيقة تبقي «…» وحدها. القديم: مجموعة أفعال واحدة تتبدل بحسب عرض الشاشة.
- `dashboards/DashboardScreen.test.tsx`: اللوحة الفارغة تعرض إضافة البطاقة لمن يبني، وتكتفي بالقول للمشاهد.
- `dashboards/DashboardRoles.test.tsx`: أسماء الأفعال كاملة مع كلمة قصيرة للنافذة الضيقة. القديم: اسم واحد لكل زر.
- `dashboards/DashboardTabs.test.tsx`: فعلان لا ثلاثة، ورأس التبويب بمقاس الضغط الجديد.
- `dashboards/LinkedFields.test.tsx`: الشريط يراقب العنوان الباقي على الصفحة. القديم: موضع شريحة الفلتر السابق.
- `dashboards/tabs.test.ts`: قائمة البطاقات التي تشغّل استعلاماً. القديم: قيمة نعم أو لا.
- `dashboards/grid.test.ts`: مقارنة الفترات تأخذ صف الجوال، والبطاقة النصفية الوحيدة كذلك.
- `dashboards/headerPeriod.test.ts`: السنة والوحدة تُقالان بجانب العنوان. القديم: الفترة بلا سنة.
- `dashboards/cardKind.test.ts`: أول رقم يقود اللوحة، ولا قائد إن تقدم رسم.
- `browse/Mini.test.tsx`: المصغّرة صفحة بخطوط أو بطاقات متباعدة حسب إعداد المؤسسة، والرقم الأول ملوّن.
- `editor/DashboardEditorTabs.test.tsx`: مخطط اللوحة بتبويباتها. القديم: قائمة صفوف وقائمة إضافة.
- `editor/widgetList.test.ts`: النقل إلى تبويب آخر فقط. القديم: تبديل الجارين وتغيير المقاس من القائمة.
- `editor/cardPayload.test.ts` و`questions/savedCard.test.ts`: القواعد نفسها عند النقل إلى تبويب. القديم: تغيير المقاس والترتيب من القائمة.
- `dashboards/AnalyticCard.test.tsx`: صفحة التعديل، لا القائمة، تحذف الموضع.

## السؤال والمنشئ
- `builder/suggestVisual.test.ts`: مقياس على تقسيمين يقترح الجدول الملوّن، وعدة مقاييس بلا تقسيم أرقام. القديم: جدول دائماً.
- `builder/columnPicker.test.ts`: أعمدة السؤال ثم المربوطة ثم المفاتيح، والبحث بالاسمين. القديم: البحث بالاسم التقني وحده.
- `builder/starters.test.ts`: الجدول يُفتح على أحدث صفوفه. القديم: بلا ترتيب افتتاحي.
- `builder/defaultNames.test.ts`: الاسم المكتوب يبقى، وغيره يتبع الدالة والفترة.
- `builder/labels.test.ts`: العمود الذي يشير إلى مفتاح مسمّى يُقرأ باسمه.
- `builder/previewScheduler.test.ts`: السؤال نفسه لا يُطلب مرتين ما لم يُمسح جوابه.
- `builder/defOps.test.ts` و`conditionModel.test.ts`: المدى والمجموع المتراكم لتقسيم واحد، والقيمة المكتوبة في الحقل تُحسب.
- `builder/Panel.test.tsx`: قائمة قرب أسفل الصفحة تُفتح فوق الجواب لا فوق الخطوات.
- `editor/drillQuestion.test.ts`: صفوف الجزء تُفتح بالأحدث أولاً. القديم: بلا ترتيب.
- `editor/QuestionEditorPage.test.tsx` و`WidgetEditorPage.test.tsx`: سؤال جديد يبدأ بسؤال «أي جدول». القديم: خطوة أولى وSQL مولّد.
- `editor/BuilderQueryPanel.test.tsx`: التراجع يظهر حين يوجد ما يُتراجع عنه، وكل خطأ يقول خطوته.
- `editor/typeConfig.test.ts`: تحويل النوع إلى رقم يمسح الأعمدة التي رسمها السابق.
- `editor/rareColumns.test.tsx`: الشلال لمبالغ على جانبي الصفر فقط.
- `editor/builderRoles.test.tsx`: يفتح المنشئ مع SQL، ولا فلتر مفتوحاً حتى يُضغط. القديم: تبويب الصفوف.
- `catalog/CatalogEntry.test.tsx`: صفحة البداية تعرض الفهرس وتسأل عن المجلد عند تعدده. القديم: اختيار المجلد في المحرر.
- `create/newChoices.test.ts`: ترتيب قائمة «جديد» ومجموعاتها، وبطاقة على اللوحة المفتوحة.

## SQL والمحررات
- `editor/PreviewCard.test.tsx`: السبب على مسرح الجواب مع تشغيل واحد، ولا أدوات بطاقة. القديم: أدوات باهتة.
- `editor/SqlAnswer.test.tsx` (كان `PreviewArea.test.tsx`): الرسم وصفوفه تبويبان، وإعدادات العرض زر مسمّى.
- `editor/SqlTables.test.tsx`: جداول SQL الأولى ثم الأكبر، والأول مفتوح، والبحث بالاسمين.
- `editor/TextEditorPage.test.tsx`: اتجاه المكتوب من نفسه، وتلميح الحقل الفارغ من الصفحة.
- `editor/LinkedFilterField.test.tsx`: كلمة «Unavailable» بدل `hidden`.
- `editor/savedQuestionCard.test.tsx`: لا نموذج إعدادات. القديم: غياب كلمة «الإعدادات».
- `explorer/NamePair.test.tsx` و`TableView.test.tsx`: مقاسات الخط والأزرار الجديدة.

## الرسوم والجداول
- `dashboards/charts/kpi.test.ts`: عدة أعمدة هي أرقام بأسمائها. القديم: خطأ إعداد.
- `dashboards/charts/kpiSeries.test.ts` و`readerText.test.ts`: الفترة السابقة باسم شهرها بلا سنة مكررة.
- `dashboards/charts/KpiSeriesCard.test.tsx` و`newTypes.test.tsx` و`PeriodComparison.test.tsx`: المقارنة جملة، والشرح بكل الخانات. القديم: «مقارنة بـ».
- `components/Riyal.test.tsx`: ارتفاع الرمز الجديد.
- `dashboards/charts/PivotChart.test.tsx` و`PivotLevelsGrid.test.tsx` و`pivot.test.ts`: الأسماء كما يقرؤها الشخص، والتواريخ مرتبة، والمبالغ بخانتين.
- `dashboards/charts/chartData.test.ts`: فترة واحدة تُرسم عموداً، والسلسلة باسم الشخص.
- `dashboards/charts/chartConfig.test.ts`: ستة أسماء على محور القيم كما كان، وثلاثة في بطاقة بارتفاع صف، والمحور ظاهر للخط والمساحة.
- `dashboards/charts/comboConfig.test.ts`: الرسم يسمّي الفترات، والمحور بعرض أطول اسم.
- `dashboards/charts/trend.test.ts`: شريط تحت الرقم وأسماء الفترتين. القديم: خط يملأ الإطار.
- `dashboards/charts/dates.test.ts` (جديد): اختبارات التواريخ المنقولة من `format.test.ts`.
- `dashboards/charts/foot.test.ts` (جديد): أماكن أسماء الفترات المنقولة من `plotWords.test.ts`.
- `components/DataTable.test.tsx`: عرض كل عمود من قيمه واسمه، والأرقام على آخر خانة. القديم: عمود التاريخ والوقت أعرض من البقية.
- `dashboards/charts/columnsInView.test.ts` (جديد): ما خرج عن النظر، وموضع العلامة.

## الإعدادات
- `admin/projects/ProjectForm.test.tsx` و`projectInput.test.ts`: المعرّف يملأ نفسه، والحجم بالميغابايت والمهلة بالثواني. القديم: أعداد صحيحة بالبايت والملّي ثانية.
- `admin/projects/ProjectsPage.test.tsx` و`ProjectPage.test.tsx`: قائمة بزر إضافة واحد، وصفحة تختبر المحفوظ.
- `workspace/data/DatabasesPage.test.tsx`: الفارغة تقود المدير إلى الإضافة.
- `admin/signin/SignInPage.test.tsx` و`signInInput.test.ts` و`googleInput.test.ts`: سطر يُحفظ وحده. القديم: نموذج واحد؛ وحالة حفظ النطاقات بلا مزوّد زالت لأن الحقل لا يظهر قبل الربط.
- `admin/users/PersonRow.test.tsx` و`PersonSettings.test.tsx` و`UsersPage.test.tsx`: بدل `UserRow.test.tsx`، صف لكل شخص.
- `admin/alerts/AlertInspector.test.tsx` (جديد) و`NumberPanel.test.tsx`: قاعدة الفحص الفاشل انتقلت إلى الأول.
- `admin/layouts/layouts.test.tsx`: نص المفتاح الجديد.
- `workspace/settingsPages.test.ts` و`pageLayout.test.ts`: صفحة القسم بلا أثر رجوع، والإعدادات خارج الصفحة الواحدة.
- `admin/identity/draft.test.ts` و`stepText.test.ts`، و`identity/derive.test.ts` و`series.test.ts`: ألوان مشتقة على الأرضية الجديدة.

## التنبيهات والتقارير
- `admin/alerts/alertSentence.test.ts`: الحد بفواصل الآلاف، والجملة بترتيب لغتها.
- `admin/alerts/alertDraft.test.ts`: الحد نفسه بفواصل أو بدونها (`sentLimit`).
- `admin/alerts/alertView.test.ts`: نتيجة الفحص بلا حقل رمز الخطأ.
- `admin/alerts/AlertsPage.test.tsx` و`CardGroup.test.tsx`: «افحص الآن» مرة، ولوحة المحفوظ وبطاقته نص لا قائمة.
- `mail/alertTime.test.ts`: حرف اليوم الأول داخل الجملة.

## الصلاحيات والأدوار والمساعد
- `admin/fields/ImpactReview.test.tsx`: كل الأجزاء تُقرأ ثم قائمة واحدة، والأسماء، وأحكام ما بعد التعليق. القديم: صفحة بعد صفحة.
- `admin/fields/FieldsPage.test.tsx`: تنبيه الحفظ، واسم الدور المنتظَر، والعودة إلى المحفوظ ليست تغييراً.
- `admin/fields/RoleDecisions.test.tsx`: الدور يقول ما ينتظره شيئاً شيئاً.
- `admin/fields/FieldPicker.test.tsx` و`LocalRevoke.test.tsx`: الاسمان معاً، والعلامة التي تأخذ حمراء ومشطوبة.
- `admin/roles/RolesPage.test.tsx` و`sentence.test.ts` و`RoleEditor.test.tsx`: قائمة صفوف روابط، وجملة بـ«أعمدة». القديم: أزرار في الصف و«الحقول».
- `admin/users/PersonAccess.test.tsx`: النص الجديد للأعمدة والتعليق.
- `assistant/Assistant.test.tsx` و`AssistantPage.test.tsx` و`Policy.test.tsx`: «قاعدة محمية»، والمدير يُقاد إلى دوره.

## العام
- `workspace/Sidebar.test.tsx` و`ProjectsTree.test.tsx` و`TopBar.test.tsx` و`auth/AuthGuard.test.tsx` و`components/ErrorState.test.tsx`: الشريط الجديد وارتفاع التحكم من قيمة واحدة.
- `api/queryClient.test.ts`: بلا اتصال تفشل القراءة والحفظ فوراً.
- `dashboards/menuPlacement.test.ts` (جديد): ضغطة إغلاق القائمة لا تذهب إلى شيء.

## الطباعة
- `export/pdf/look.test.ts` (جديد): أشرطة مطبوعة بأرقام دقيقة.
- `export/pdf/cards.test.ts`: بطاقة عدة أرقام بأسمائها، والتاريخ بالكلمات.

## الخادم
- `crates/bi-server/src/reports/rows.rs`: حالة «بلا عمود مسمّى» بعمود واحد، لأن العمودين صارا رقمين؛ ومعها اختبار لذلك.
- `crates/bi-server/src/routes/admin/fields/impact/channels/tests.rs`: اسم كل رابط وتقرير وتنبيه. القديم: العدد وحده.
- `crates/bi-server/src/routes/admin/fields/impact/tests.rs`: دور يعود بأقل مما كان له يُقال إنه يخسر.
- `crates/bi-server/src/identity/page_tests.rs` و`src/routes/identity/tests.rs` و`tests/fixtures/identity_vectors.json`: ألوان على الأرضية الجديدة. `vector_tests.rs`: تعليق فقط.

## اختبارات أُزيلت مع ميزتها
| الملف | الميزة التي أُزيلت | ما تولّى مكانه |
| --- | --- | --- |
| `builder/QuestionPanel.test.tsx` | لوحة الخطوات الأربع | `builder/DeskLayout.test.tsx` و`TableStart.test.tsx` و`TableStep.test.tsx` |
| `editor/PreviewTabs.test.tsx` | تبويبا المعاينة | `editor/SourceTabs.test.tsx` و`SqlAnswer.test.tsx` |
| `editor/CardList.test.tsx` | قائمة البطاقات ونقلها صفاً صفاً | `editor/BoardPlan.test.tsx` للمخطط؛ حالات النقل بلا بديل |
| `editor/DescriptionSection.test.tsx` | قسم الوصف المستقل | `editor/BoardAbout.test.tsx` |
| `admin/users/UserRow.test.tsx` | جدول المستخدمين | ملفات `PersonRow` و`PersonSettings` و`UsersPage` |

وأُزيلت حالات `moveWidget` والمقاس من القائمة في `editor/widgetList.test.ts`.
