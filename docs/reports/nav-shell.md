# تقرير إغلاق المسار: nav-shell

## الخلاصة
بعد هذا المسار لا مبدّل مشروع. في الواجهة شريط أقسام بأربعة أقسام (الرئيسية، اللوحات، البيانات، الإعدادات) بجانبه عمود في صفحات العمل وحدها (اللوحة، والجدول، وصفحة الإعدادات). صفحات التصفح (`/` و`/dashboards` و`/projects/:id` و`/folders/:id` و`/data` و`/data/:id`) بلا عمود، تطبيقاً لـThe One List Rule. كل المشاريع في شجرة واحدة، وصفحات الإدارة (الأشخاص والصلاحيات وقواعد البيانات والروابط العامة والتنبيهات) تسكن تحت `/settings/*`، والمستعرض يبدأ بخريطة القواعد في `/data`، والروابط القديمة تتحول بـ`replace` مع الاستعلام. لا Rust ولا مكتبة جديدة، ولا طلب جديد في الشجرة.

## ما تغيّر ملفاً ملفاً
المسارات نسبة إلى `frontend/src/` ما لم تكن غير ذلك.

* `DESIGN.md`: سطر Overview وسطرا المحررين (النص والبطاقة): بلا شريط أقسام وبلا عمود فوق 760px.
* `App.tsx`: جدول المسارات الجديد كاملاً، وتحويل القديمة من `LEGACY_ROUTES`، وصفحات الإعدادات والبيانات والتصفح lazy.
* `components/AppLayout.tsx`: الشبكة: شريط الأقسام ثم عمود صفحة العمل وحدها، والمحرر بلا شريط، وحالة إخفاء العمود، وسياق الصفحة.
* `components/Breadcrumbs.tsx`: يبدأ المسار بزر «إظهار القائمة» حين يخفي الشخص العمود.
* `components/ShowColumnButton.tsx`: جديد: زر «إظهار القائمة»، لا يُرسم إلا حين يلزم وليس على الجوال.
* `components/ThemeToggle.tsx`: محذوف: زر المظهر خرج من الشريط العلوي.
* `components/icons.tsx`: أيقونات home وsettings وpanelStart وfolder.
* `components/theme.ts`: اختيار المظهر ثلاثي (داكن وفاتح وتلقائي)، والتلقائي يتبع الجهاز.
* `features/admin/AdminGuard.tsx`: `SettingsGuard`: المشاهد على `/settings/*` يذهب إلى `/`.
* `features/admin/adminQueries.ts`: `useProjects(enabled)`: المشاهد لا يطلب قائمة المشاريع الإدارية.
* `features/admin/alerts/AlertEditor.tsx`: رابط قديم إلى الجديد (تغيير الرابط وحده).
* `features/admin/alerts/AlertEditorHeader.tsx`: رابط قديم إلى الجديد (تغيير الرابط وحده).
* `features/admin/alerts/AlertEditorPage.tsx`: رابط قديم إلى الجديد (تغيير الرابط وحده).
* `features/admin/alerts/AlertInspector.tsx`: رابط قديم إلى الجديد (تغيير الرابط وحده).
* `features/admin/alerts/AlertListStates.tsx`: رابط قديم إلى الجديد (تغيير الرابط وحده).
* `features/admin/alerts/AlertMessagePage.tsx`: رابط قديم إلى الجديد (تغيير الرابط وحده).
* `features/admin/alerts/AlertTable.test.tsx`: المسارات المتوقعة الجديدة في الاختبار.
* `features/admin/alerts/AlertsPage.tsx`: رابط قديم إلى الجديد (تغيير الرابط وحده).
* `features/admin/alerts/InspectorActions.tsx`: رابط قديم إلى الجديد (تغيير الرابط وحده).
* `features/admin/alerts/ProblemBlock.tsx`: رابط قديم إلى الجديد (تغيير الرابط وحده).
* `features/admin/alerts/lazyRoute.tsx`: رابط قديم إلى الجديد (تغيير الرابط وحده).
* `features/admin/alerts/useEditorSave.ts`: رابط قديم إلى الجديد (تغيير الرابط وحده).
* `features/admin/dashboards/DashboardRow.tsx`: رابط قديم إلى الجديد (تغيير الرابط وحده).
* `features/admin/dashboards/DashboardsAdminPage.tsx`: رابط قديم إلى الجديد (تغيير الرابط وحده).
* `features/admin/links/PublicLinksPage.tsx`: رابط قديم إلى الجديد (تغيير الرابط وحده).
* `features/admin/projects/ProjectPage.test.tsx`: المسارات المتوقعة الجديدة في الاختبار.
* `features/admin/projects/ProjectPage.tsx`: رابط قديم إلى الجديد (تغيير الرابط وحده).
* `features/admin/projects/ProjectsPage.tsx`: رابط قديم إلى الجديد (تغيير الرابط وحده).
* `features/dashboards/AlertBell.test.tsx`: المسارات المتوقعة الجديدة في الاختبار.
* `features/dashboards/CardStates.test.tsx`: المسارات المتوقعة الجديدة في الاختبار.
* `features/dashboards/DashboardHeader.tsx`: رابط قديم إلى الجديد (تغيير الرابط وحده).
* `features/dashboards/DashboardScreen.test.tsx`: المسارات المتوقعة الجديدة في الاختبار.
* `features/dashboards/DashboardTabs.test.tsx`: المسارات المتوقعة الجديدة في الاختبار.
* `features/dashboards/TabNotices.tsx`: رابط قديم إلى الجديد (تغيير الرابط وحده).
* `features/dashboards/ValueNotes.tsx`: رابط قديم إلى الجديد (تغيير الرابط وحده).
* `features/dashboards/alertLinks.test.ts`: المسارات المتوقعة الجديدة في الاختبار.
* `features/dashboards/alertLinks.ts`: رابط قديم إلى الجديد (تغيير الرابط وحده).
* `features/dashboards/cardTools.test.tsx`: المسارات المتوقعة الجديدة في الاختبار.
* `features/dashboards/cardTools.ts`: رابط قديم إلى الجديد (تغيير الرابط وحده).
* `features/dashboards/rows/RowsScreen.test.tsx`: المسارات المتوقعة الجديدة في الاختبار.
* `features/dashboards/rows/RowsScreen.tsx`: رابط قديم إلى الجديد (تغيير الرابط وحده).
* `features/dashboards/share/ShareBodies.test.tsx`: المسارات المتوقعة الجديدة في الاختبار.
* `features/dashboards/share/ShareList.tsx`: رابط قديم إلى الجديد (تغيير الرابط وحده).
* `features/editor/CardList.tsx`: رابط قديم إلى الجديد (تغيير الرابط وحده).
* `features/editor/DashboardEditorPage.tsx`: رابط «كل اللوحات»، وزر «إظهار القائمة» (أكثر من تغيير الرابط، انظر الافتراضات).
* `features/editor/DashboardEditorTabs.test.tsx`: المسارات المتوقعة الجديدة في الاختبار.
* `features/editor/EditCardPage.tsx`: رابط قديم إلى الجديد (تغيير الرابط وحده).
* `features/editor/TextEditorPage.test.tsx`: المسارات المتوقعة الجديدة في الاختبار.
* `features/editor/TextEditorPage.tsx`: رابط قديم إلى الجديد (تغيير الرابط وحده).
* `features/editor/WidgetEditorPage.test.tsx`: المسارات المتوقعة الجديدة في الاختبار.
* `features/editor/WidgetEditorPage.tsx`: رابط قديم إلى الجديد (تغيير الرابط وحده).
* `features/editor/useCardDraft.ts`: رابط قديم إلى الجديد (تغيير الرابط وحده).
* `features/explorer/TablesPage.tsx`: محذوف: حلّت محله صفحة القاعدة `/data/:id`.
* `features/explorer/schema.ts`: `tablesPath` يعطي `/data/:id` (المسار وحده).
* `features/explorer/tableState.test.ts`: المسارات المتوقعة الجديدة.
* `features/explorer/tableState.ts`: مسار الجدول `/data/:id/:table` (المسار وحده).
* `features/explorer/trail.test.ts`: نصوص مسارات العينة.
* `features/workspace/AccountMenu.tsx`: الدور والمظهر الثلاثي في قائمة الحساب، وعرضها 280px.
* `features/workspace/BrowsePages.tsx`: جديد: قوائم بسيطة لـ`/dashboards` (للمشاهد) و`/projects/:id` و`/folders/:id` بحالاتها الأربع، حتى تُرسم خرائط `nav-browse`.
* `features/workspace/ContextColumn.tsx`: جديد: عمود صفحة العمل: الرأس وزر الإخفاء، وجسم القسم، وذيل الحقوق.
* `features/workspace/DashboardsTree.test.tsx`: جديد: الفرع المفتوح والأثر ومشروع واحد وحقل التصفية والفارغ.
* `features/workspace/DashboardsTree.tsx`: جديد: شجرة اللوحات لكل المشاريع، أثر الموقع، ومشروع واحد بلا مستوى مشروع، وحقل التصفية.
* `features/workspace/DataGuard.tsx`: جديد: من لا يتصفح جداول يذهب إلى `/`.
* `features/workspace/DataTree.tsx`: جديد: عمود البيانات: القواعد فوق جداولها، وقاعدة واحدة قائمة مسطحة، وحقل تصفية الجداول.
* `features/workspace/Drawer.tsx`: جديد: درج الجوال: الشعار والإغلاق ومربعات الأقسام ثم العمود، يظهر فوراً عند الفتح.
* `features/workspace/FilterField.tsx`: جديد: حقل التصفية في رأس العمود.
* `features/workspace/FolderTree.tsx`: محذوف: حلّت محلها `DashboardsTree`.
* `features/workspace/HomePlaceholder.tsx`: جديد: الرئيسية المؤقتة، سطر يشير إلى اللوحات.
* `features/workspace/Monogram.tsx`: جديد: حرف المشروع على لون التمييز.
* `features/workspace/PageCredit.test.tsx`: جديد: حالتا الظهور.
* `features/workspace/PageCredit.tsx`: جديد: «بواسطة مجهر» مرة واحدة في الشاشة: في ذيل العمود إن ظهر وإلا في ذيل الصفحة.
* `features/workspace/ProjectSwitcher.tsx`: محذوف: لا مبدّل مشروع.
* `features/workspace/Rail.test.tsx`: جديد: الترتيب والقسم الحالي ونطاق المشاهد.
* `features/workspace/Rail.tsx`: جديد: شريط الأقسام وظهورها حسب الدور وصلاحية التصفح.
* `features/workspace/Redirect.tsx`: جديد: تحويل بـ`replace` يحفظ الاستعلام.
* `features/workspace/SectionNav.tsx`: محذوف: روابط الإدارة صارت في الإعدادات.
* `features/workspace/SettingsLayout.tsx`: جديد: مسار «الإعدادات ثم الصفحة» فوق صفحات الإعدادات.
* `features/workspace/SettingsMenu.tsx`: جديد: عمود الإعدادات بمجموعاته.
* `features/workspace/Sidebar.tsx`: محذوف: حلّ محله الشريط والعمود والدرج.
* `features/workspace/ThemeChoice.test.tsx`: جديد: الخيارات الثلاثة والمختار وTab.
* `features/workspace/ThemeChoice.tsx`: جديد: المظهر الثلاثي، التركيز على المختار والأسهم تنقل.
* `features/workspace/TopBar.tsx`: بلا مبدّل مشروع ولا زر مظهر.
* `features/workspace/TreeRows.tsx`: جديد: صف الحاوية وفروع خط الأثر.
* `features/workspace/columnPref.ts`: جديد: حفظ إخفاء العمود في المتصفح.
* `features/workspace/currentProject.test.ts`: اختبارات المواضع الجديدة.
* `features/workspace/currentProject.ts`: موضع الطريق: اللوحة والقاعدة والجدول للمسارات الجديدة، وحُذف اختيار المشروع المحفوظ.
* `features/workspace/data/DataCrumbs.tsx`: جديد: مسار ما فوق الجدول.
* `features/workspace/data/DataMapPage.tsx`: جديد: خريطة البيانات `/data` بحالاتها الأربع، وتتخطى القاعدة الواحدة.
* `features/workspace/data/DataTablePage.tsx`: جديد: صفحة الجدول كما كانت تحت المسار وزر الإظهار.
* `features/workspace/data/DatabasePage.tsx`: جديد: `/data/:id` جداول القاعدة شبكةً مع التصفية.
* `features/workspace/data/DatabasePanel.tsx`: جديد: لوحة القاعدة: العدد وأكبر ثلاثة جداول.
* `features/workspace/data/TableCell.tsx`: جديد: خلية الجدول: الاسم والصفوف وخط 2px لوغاريتمي.
* `features/workspace/data/dataModel.test.ts`: جديد: اختبارات النموذج.
* `features/workspace/data/dataModel.ts`: جديد: أكبر الجداول وعلامة المحرك وطول الخط.
* `features/workspace/data/grids.ts`: جديد: شبكات الألواح والخلايا (فواصل مشتركة، وآخر صف قصير شريط وحده).
* `features/workspace/lazyPages.tsx`: جديد: غلافات التحميل عند الطلب لصفحات الإعدادات والبيانات والتصفح.
* `features/workspace/legacyRoutes.test.ts`: جديد: كل رابط قديم يصل إلى مكانه، وأسماء الجداول تبقى مشفرة.
* `features/workspace/legacyRoutes.ts`: جديد: جدول الروابط القديمة وأهدافها.
* `features/workspace/navStyles.ts`: أصناف صفوف العمود الجديدة.
* `features/workspace/pageLayout.test.ts`: اختبارات الأنواع.
* `features/workspace/pageLayout.ts`: نوع الصفحة (خريطة أو عمل أو محرر) والقسم لكل مسار.
* `features/workspace/sections.test.ts`: جديد: الظهور حسب الدور والتصفح.
* `features/workspace/sections.ts`: جديد: الأقسام الأربعة وظهورها.
* `features/workspace/settingsPages.test.ts`: جديد.
* `features/workspace/settingsPages.ts`: جديد: مجموعات الإعدادات وصفحاتها، والصفحات التي ترسم رأسها بنفسها.
* `features/workspace/shell.ts`: جديد: سياق العمود الذي تقرؤه الصفحات.
* `features/workspace/treeModel.test.ts`: جديد.
* `features/workspace/treeModel.ts`: جديد: الفتح الافتراضي والتصفية وتلوين الأثر.
* `features/workspace/useCurrentProject.ts`: محذوف: لا مشروع حالي بعد الآن.
* `features/workspace/useDashboardCrumbs.ts`: المشروع والمجلد في المسار يقودان إلى صفحتيهما.
* `features/workspace/useDrawer.ts`: جديد: حالة الدرج والتركيز وEscape.
* `features/workspace/useOpen.ts`: جديد: فتح وإغلاق الصفوف، واختيار السهم يغلب الافتراضي.
* `i18n/ar.json`: مفاتيح جديدة، وحذف 9 مفاتيح صارت بلا استعمال، وعنواني «الأشخاص» و«قواعد البيانات».
* `i18n/en.json`: المقابل الإنجليزي لكل مفتاح.

* `docs/reports/nav-shell/*.png`: 26 لقطة (1440 و390، للمدير والمشاهد وحالات أخرى).
* `docs/reports/nav-shell.md` و`docs/progress.md`: هذا التقرير، وصف المسار "v2، مدموج".

## الشرائح
1. **المسارات:** جدول Routes and redirects كاملاً في `App.tsx` ومصدر التحويل `legacyRoutes.ts` (مختبَر). المشاهد على `/settings/*` يذهب إلى `/`، ومن لا يتصفح جداول على `/data` يذهب إلى `/`. صفحات الإعدادات والبيانات وقوائم التصفح lazy. تحقق منها في المتصفح: `/admin/dashboards/1?tab=2` يصير `/dashboards/1/edit?tab=2`، و`/projects/1/tables/orders` يصير `/data/1/orders`، و"رجوع" بعد التحويل لا يعود إلى الرابط القديم.
2. **الشريط العلوي:** الشعار ثم الحساب، ومكان البحث و"جديد" فارغ. قائمة الحساب فيها الاسم والبريد والدور، والمظهر ثلاثي (داكن | فاتح | تلقائي) والتركيز يدخل على الخيار المختار وأسهم الكيبورد تنقل بينها، ثم اللغة والخروج.
3. **الشريط والعمود:** العمود في صفحات العمل وحدها. الشريط: البيانات لمن يتصفح جداول مشروعاً على الأقل، والإعدادات للمدير وحده، والعنصر يفتح أول صفحة في قسمه دائماً. العمود يُخفى بزره ويُحفظ في المتصفح، وزر "إظهار القائمة" يبدأ المسار في كل صفحة عمل. الشجرة من `GET /workspace/tree` كما هي: لا يفتح إلا فرع اللوحة المفتوحة، واختيار السهم يغلب الافتراضي، وخط الأثر يرسم الطريق إلى اللوحة بلون التمييز، ومشروع واحد بلا مستوى مشروع، وحقل التصفية فوق ثمانية مشاريع. عمود البيانات: القواعد فوق جداولها بالاسم مع عددها التقريبي، وحقل التصفية فوق اثني عشر جدولاً، وقاعدة واحدة تُعرض جداولها قائمة مسطحة تحت اسمها.
4. **الإعدادات:** العمود قائمة بمجموعاتها: الأشخاص والصلاحيات (الأشخاص، الصلاحيات)، والبيانات (قواعد البيانات)، والمشاركة والمتابعة (الروابط العامة، والتنبيهات بعد أن دُمجت في `main`). المسارات `/settings/people` و`/permissions` و`/databases` و`/databases/:id` و`/public-links` و`/alerts`. قسم المجلدات باقٍ في صفحة القاعدة. "عام" و"الهوية" لا تظهران لأنهما لم تُبنيا.
5. **البيانات:** `/data` خريطة بلوحة لكل قاعدة: اسمها وعدد جداولها وأكبر ثلاثة جداول، وعلامة المحرك للمدير، وتُتخطى بقاعدة واحدة. الأرقام من `GET /projects/:id/schema` لكل قاعدة، بمفتاح الكاش نفسه الذي يشاركه المنشئ وصفحة الجدول (خمس دقائق). `/data/:id` شبكة خلايا مرتبة بالاسم، لكل خلية الاسم وعدد الصفوف التقريبي وخط 2px على مقياس لوغاريتمي. `/data/:id/:table` صفحة الجدول كما كانت، وزر "سؤال من هذا الجدول" يعمل.
6. **الجوال:** الدرج: الشعار وزر الإغلاق، ثم مربعات الأقسام صفاً واحداً، ثم العمود في صفحة العمل. يُفتح والتركيز على مربع القسم الحالي، ويُغلق بـEscape أو بالرابط أو بالستار، ومخفي عن التركيز وهو مغلق. على صفحة تصفح أو الرئيسية هو المربعات وحدها بطولها.
7. **متابعتا التصميم:** سطر Overview في `DESIGN.md`، وسطرا المحررين (النص والبطاقة).

## نتائج الفحوص
كلها من `just check` واحد بعد `git merge main` (وبعد `cargo clean -p bi-engine -p bi-store -p bi-server -p metabase-import`)، وانتهى بنجاح (رمز الخروج 0):
* `scripts/check-rules.sh --self-test` ثم `scripts/check-rules.sh`: نجح (`check-rules: OK`، ومعه تكافؤ المفاتيح في `ar.json` و`en.json`).
* `cargo fmt --all -- --check`: نجح.
* `cargo clippy --workspace --all-targets -- -D warnings`: نجح بلا تحذير.
* `cargo test --workspace`: نجح، 1205 اختباراً ولا فاشل. لا Rust في هذا المسار، وهذا للتحقق من أن الدمج لم يكسر شيئاً.
* `npm run typecheck`: نجح.
* `npm run lint`: نجح (`--max-warnings 0`).
* `npm run test`: نجح، 180 ملفاً و1475 اختباراً.
* `npm run build`: نجح.
* لم يُشغَّل: `just mem` (لم يُمس مسار الاستعلام) و`just test-db` (اختبارات المحرك الحية على Docker، خارج `just check`).
* الفحص البصري: خادم على 8212 وVite على 5251 على قاعدة مؤقتة جديدة (لا نسخة من `target/trial.db`)، وقاعدة MariaDB مؤقتة بجداول وهمية. فُحصت بالمتصفح: التحويلات القديمة مع الاستعلام و"رجوع"، وحراس المشاهد ومن لا يتصفح جداول، وإخفاء العمود وبقاؤه بعد إعادة التحميل، وقائمة الحساب (التركيز والأسهم)، وحقل التصفية فوق ثمانية مشاريع، ومشروع واحد وقاعدة واحدة، والدرج (التركيز وEscape والرابط)، والعربية والإنجليزية، والداكن والفاتح، وأعمدة الشبكات عند 1500 و1240 و1100 و1000 و700.

## حجم الحزمة الأولى
القياس: ما يحمّله `index.html` عند أول فتح (المدخل وما يستورده مباشرة)، بعد `npm run build`.

| | قبل | بعد |
| --- | --- | --- |
| ملف المدخل `index-*.js` | 70.5 كيلوبايت (19.4 مضغوطاً) | 41.6 كيلوبايت (12.0 مضغوطاً) |
| مجموع ما يحمّله `index.html` | 467.6 كيلوبايت (154.7 مضغوطاً) | 434.3 كيلوبايت (145.0 مضغوطاً) |

"قبل" مقاس على `main` عند بدء المسار، و"بعد" على الفرع بعد دمج `main` (فيه مفاتيح ترجمة وروابط من مسار التنبيهات، أي نحو 2.7 كيلوبايت زائدة في المدخل ليست من هذا المسار). الحزمة صغرت رغم إضافة الشريط والعمود، لأن صفحات الإعدادات (الأشخاص والصلاحيات والمشاريع) كانت تُستورد في المدخل مباشرة وصارت lazy مع صفحات البيانات وقوائم التصفح. صفحة التنبيهات كانت lazy أصلاً. لم يُضف طلب شبكة: الشجرة تُطلب مرة، وعمود البيانات لا يقرأ مخطط قاعدة إلا حين تُفتح (والخريطة تقرأ لكل قاعدة مرة كل خمس دقائق).

## اللقطات
في `docs/reports/nav-shell/`، بعد تحميل الخطوط، على قاعدة مؤقتة جديدة في مجلد مؤقت (لا نسخة من `target/trial.db`، ولا لمس لـ`target/metabase-export` ولا للخادم على 8080)، فيها 9 مشاريع بأسماء وهمية وMariaDB مؤقتة بجداول وهمية:
* المدير 1440: `admin-1440-home` و`-dashboard` و`-dashboards` و`-data-map` و`-database` و`-table` و`-table-light` و`-settings` و`-account-menu` و`-column-hidden`.
* المدير 390: `admin-390-dashboard` و`-data-map` و`-database` و`-settings` و`-drawer-work-page` و`-drawer-map-page`.
* المشاهد (مشروعان يتصفح جداولهما وثالث لا يتصفح): `viewer-1440-home` و`-dashboard` و`-data-map` و`-table`، و`viewer-390-dashboard` و`-data-map` و`-drawer`.
* حالات: `solo-viewer-1440-dashboard` و`-table` (مشروع واحد: بلا مستوى مشروع وبلا خطوة قاعدة)، و`viewer-no-tables-1440-dashboard` (عنصران في الشريط).

## الافتراضات والأسئلة المفتوحة
1. **عنصر "عام" في الإعدادات غير مبني**، فـ`/settings` و`/admin` يحوّلان إلى `/settings/people` (أول صفحة مبنية) لا إلى `/settings/general` كما في الجدول. يتبدل حين تُبنى "عام".
2. **علامة المحرك في خريطة البيانات للمدير وحده.** `kind` لا يأتي في `GET /workspace/tree`، وقراءته من `GET /admin/projects` مغلقة على المشاهد. المشاهد يرى العدد وأكبر الجداول بلا اسم المحرك، والنسخة ("MySQL 8.0") لا يعرفها الخادم أصلاً. لتكتمل يحتاج الخادم حقلاً في الشجرة (بند 4 في "API and store needs" بتصميم التنقل).
3. **ملفان خارج الحدود المكتوبة:**
   * `features/dashboards/DashboardContent.tsx` فيه سطر "بواسطة مجهر" في ذيل اللوحة، فتظهر العبارة مرتين على صفحة اللوحة (ذيل العمود وذيل الصفحة) بدل مرة كما في القاعدة. لم أعدّله لأنه ليس في ملفات المسار. الإصلاح سطر واحد: استبداله بـ`<PageCredit className="mt-3.5" />` المبني والجاهز في `workspace/PageCredit.tsx`، فيختفي عند ظهور العمود.
   * `features/editor/DashboardEditorPage.tsx` ملف فيه رابط قديم فعدّلتُه، لكني أضفتُ فيه أيضاً زر "إظهار القائمة" وهو أكثر من تغيير الرابط. إن رفضه المدير يُحذف سطران بلا أثر على غيره.
4. **محررا التنبيه (`/settings/alerts/new` و`/:id/edit`) وصفحة معاينة الرسالة** ما زالت صفحات عمل بعمود، لأن مسار التنبيهات بُني على أنها داخل الهامش المعتاد. التصميم (`alerts.md`) يريدها "workbench" بلا شجرة فوق 760px مثل محرر البطاقة. تحويلها يحتاج مراجعة تخطيط تلك الصفحات (تُحسب بطول الشاشة)، فتركتُها. صفحتا الإعدادات تعرضان رأسهما الخاص بلا مسار الإعدادات المكرر.
5. **"قاعدة البيانات" هي المشروع** في الواجهة، وعنوان صفحاته القديمة صار "قواعد البيانات" و"الأشخاص" (مفتاحا `admin.projects` و`admin.users`)، وباقي نصوص `projects.*` كما هي ("إضافة مشروع").
6. **نقطة "الإعدادات" المرجانية** (فشل تقرير أو تنبيه) لم تُبنَ، كما في ملف المسار.
7. **أعداد الجداول في عمود البيانات** تظهر لقاعدة قُرئ مخططها (المفتوحة، أو التي مرّت بها الخريطة في آخر خمس دقائق)؛ لا أقرأ مخطط كل قاعدة بسبب عدد في عمود.
8. **صفحات التصفح المؤقتة:** `/dashboards` يبقى شاشة المدير الحالية (فيها إنشاء اللوحات وتعديلها وحذفها)، وللمشاهد قائمة مشاريع بسيطة؛ `/projects/:id` و`/folders/:id` قوائم روابط؛ الرئيسية سطر يشير إلى اللوحات. كلها بحالاتها (تحميل وفارغ وخطأ وبيانات) وتُستبدل في `nav-browse`.

## ما بقي لـnav-browse
الرئيسية (المفضلة وآخر ما فُتح وكل المشاريع)، ومحتوى `/dashboards` و`/projects/:id` و`/folders/:id` (اللوحات المصغّرة، وإدارة المجلدات واللوحات من مكانها بدل صفحة القاعدة)، والمفضلة في عمود اللوحات، ومصغّرات اللوحات. وقف `nav-browse` على: إصلاح ذيل DashboardContent (البند 3)، وحقل المحرك للمشاهد.
