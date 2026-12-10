# تقدّم البناء

سجلّ داخلي لفريق البناء، نُقل من README. القواعد في [AGENTS.md](../AGENTS.md)، والخطة في [PROJECT_PLAN.md](../PROJECT_PLAN.md)، وتقارير الإغلاق في [reports/](reports/).

## التقدم نحو v1

**آخر تحديث:** 2026-12-10

**الإجمالي: 68 من 68 مساراً مدموجاً (100%).** مسارات الإصدار الثاني (الصفوف `v2` في الجدول) خارج هذه النسبة.

النسبة تعدّ المسارات المدموجة في `main` بعد نجاح `just check`، لا حجم العمل في كل مسار. العدد الكلي يزيد حين تكشف تقارير الإغلاق عملاً جديداً.

| المرحلة | المحتوى | المدموج | النسبة |
| --- | --- | --- | --- |
| 0 | التأسيس | 1 من 1 | 100% |
| 1 | اختبار الخطر | 3 من 3 | 100% |
| 2 | SQLite والدخول والصلاحيات | 6 من 6 | 100% |
| 3 | المحرك | 9 من 9 | 100% |
| 4 | المستعرض والـAPIs | 3 من 3 | 100% |
| 5 | الواجهة الأساسية والمستعرض | 5 من 5 | 100% |
| 6 | المحرر واللوحات | 6 من 6 | 100% |
| 7 | نقل Metabase | 10 من 10 | 100% |
| 8 | التغليف والنشر | 7 من 7 | 100% |
| 2.7 | الهوية البصرية وشكل اللوحة (تعديل الخطة 2.7) | 3 من 3 | 100% |
| 2.8 | تنسيق الأرقام ورمز الريال وألوان الرسوم (تعديل الخطة 2.8) | 1 من 1 | 100% |
| 2.9 | أدوات البطاقة في الجوال وتسميات المحور (تعديل الخطة 2.9) ومراجعة التصميم | 6 من 6 | 100% |
| 2.12 | واجهة بلا SQL ظاهر (تعديل الخطة 2.12) | 1 من 1 | 100% |
| 2.13 | لوحة ببطاقات من أكثر من مشروع (تعديل الخطة 2.13) | 2 من 2 | 100% |
| المحرر | محرر البطاقة الجديد (المنضدة) | 3 من 3 | 100% |
| أدوات | فحص القواعد آلياً | 1 من 1 | 100% |
| إصلاحات | عيوب ظهرت في تجربة النقل | 1 من 1 | 100% |

## المسارات

الحالات: **مدموج**، **يعمل**، **جاهز** (ملفه مكتوب ولم يبدأ)، **ينتظر** (يعتمد على مسار لم يُدمج).

| المرحلة | المسار | ماذا يبني | الحالة |
| --- | --- | --- | --- |
| 0 | `foundation` | Workspace، وبوابة الجودة، وهيكل الواجهة، وفحص الذاكرة | مدموج |
| 1 | `engine-template` | محلل قالب الفلاتر وأداة قياس الخطر | مدموج |
| 1 | [`risk-mbql5`](tracks/risk-mbql5.md) | أداة القياس تقرأ شكل الأسئلة في Metabase الحالي (MBQL 5) | مدموج |
| 1 | `metabase-risk` | القياس على Metabase الحقيقي: 298 سؤالاً، منها 69 SQL مقبول، و107 بـField Filter، و122 مبنياً بالواجهة ([التقرير](reports/risk-mbql5.md)) | مدموج |
| 2 | `store` | مخطط SQLite ومستودعات المستخدمين والمشاريع والصلاحيات | مدموج |
| 2 | `store-content` | مستودعات اللوحات والبطاقات وسجل الاستعلامات | مدموج |
| 2 | `server-auth` | OIDC والجلسات وفحص Origin و`rbac.rs` | مدموج |
| 2 | `server-admin` | مسارات الإدارة و`/workspace/tree` | مدموج |
| 2 | `auth-hardening` | تخزين معرّف الجلسة كـhash، والعودة للصفحة المطلوبة بعد الدخول، وفك ربط الحساب | مدموج |
| 2 | `auth-polish` | `return_to` في دخول التطوير وعند فشل الدخول، وبيان هل المستخدم مربوط | مدموج |
| 3 | `engine-guard` | حارس SQL على AST | مدموج |
| 3 | `engine-output` | مخزن الإخراج المحدود وكاتبا JSON وCSV وحد التزامن | مدموج |
| 3 | `engine-mysql` | أنواع MySQL، والجلسة، والتنفيذ، والـpool لكل مشروع | مدموج |
| 3 | `engine-fixes` | رفض متغير داخل سلسلة نصية، وكتابة الأرقام الكبيرة نصاً في JSON، وتاريخ غير صالح | مدموج |
| 3 | `mem-linux` | فحص الذاكرة تحت حمل استعلامات حقيقية على Linux | مدموج |
| 3 | [`mem-fix`](tracks/mem-fix.md) | إبقاء خانة التزامن حتى يُرسل الرد، وتنظيف الكاش في الهدوء، ثم مقارنة المخصص | مدموج |
| 3 | [`decimal-text`](tracks/decimal-text.md) | الأرقام العشرية تصل المتصفح بخاناتها كاملة (`47.10` لا `47.1`) | مدموج |
| 3 | [`db-select`](tracks/db-select.md) | `db_name` في المشروع هو القاعدة المختارة للاتصال دائماً | مدموج |
| 3 | [`csv-datetime`](tracks/csv-datetime.md) | التاريخ والوقت في CSV بصيغة يقرؤها Excel | مدموج |
| 4 | `engine-explorer` | فهرس الجداول والتصفح والفرز والبحث | مدموج |
| 4 | `server-query` | تنفيذ البطاقة وتصديرها ومعاينة SQL والكاش | مدموج |
| 4 | `server-explorer` | مسارات المستعرض وتصدير الجدول | مدموج |
| 5 | `web-shell` | التوجيه، وحارس الدخول، والحالات الأربع، وشجرة المشاريع | مدموج |
| 5 | `web-errors` | ترجمة كل رموز الخطأ، وخطأ الدخول، والتحويل عند انتهاء الجلسة | مدموج |
| 5 | `web-admin` | شاشات الإدارة | مدموج |
| 5 | `web-admin-extras` | العودة للصفحة بعد الدخول، وزر فك الربط، وزر اختبار الاتصال | مدموج |
| 5 | `web-explorer` | شاشة المستعرض والقفز عبر العلاقات | مدموج |
| 6 | `web-charts` | مكونات الرسوم وبطاقة KPI والجدول الافتراضي، مع اختبارات الواجهة | مدموج |
| 6 | `web-editor` | محرر SQL وشاشة البطاقة وتعريف فلاتر اللوحة | مدموج |
| 6 | `web-dashboards` | صفحة اللوحة بالرسوم والفلاتر | مدموج |
| 6 | `web-polish` | عيوب ظهرت في المتصفح: زر الإعادة، والقائمة على الشاشة الضيقة، والرسم الخطي | مدموج |
| 6 | [`web-finish`](tracks/web-finish.md) | إكمال الجداول في المحرر، والجمع العربي، وتتمات صغيرة | مدموج |
| 6 | [`web-tail`](tracks/web-tail.md) | التمرير عند التنقل، وترويسة الجدول الفارغ، وبقية صيغ الجمع | مدموج |
| 7 | `metabase-import` | أداة نقل لوحات Metabase | مدموج |
| 7 | `import-fixes` | كتابة اللوحة وبطاقاتها في معاملة واحدة، وأسماء المجموعات | مدموج |
| 7 | [`metabase-safe-export`](tracks/metabase-safe-export.md) | تصدير Metabase بجلسة المتصفح بدل مفتاح API، وبلا أي حقل عن البيانات | مدموج |
| 7 | [`filter-census`](tracks/filter-census.md) | عدّ أنواع Field Filters في Metabase الحقيقي قبل بناء تحويلها | مدموج |
| 7 | [`import-field-filters`](tracks/import-field-filters.md) | أداة النقل تحوّل Field Filters إلى شروط اختيارية بصيغة مِجهَر (الخطة 2.11) | مدموج |
| 7 | [`import-text-cards`](tracks/import-text-cards.md) | بطاقات النص والعناوين في لوحات Metabase لا توقف النقل، وتُعدّ في التقرير | مدموج |
| 7 | [`fake-fill`](tracks/fake-fill.md) | سكربت يملأ قاعدة محلية فارغة ببيانات وهمية لتجربة النقل | مدموج |
| 7 | [`import-filter-in-block`](tracks/import-filter-in-block.md) | Field Filter داخل كتلة `[[ ]]` يُحوَّل إلى شرط مجرد بدل أن تُترك البطاقة | مدموج |
| 7 | [`import-filter-alias`](tracks/import-filter-alias.md) | الشرط المحوَّل يستعمل الاسم المستعار للجدول حين يكون له واحد في السؤال | مدموج |
| 7 | [`multi-project-import`](tracks/multi-project-import.md) | نقل لوحة Metabase بطاقاتها من أكثر من قاعدة (الخطة 2.13) | مدموج |
| 8 | `docker-image` | صورة Docker، ومثال systemd، وقياس الذاكرة على Linux | مدموج |
| 8 | [`backup`](tracks/backup.md) | أمر النسخ الاحتياطي، ووثائق النسخ والاستعادة وHTTPS | مدموج |
| 8 | [`packaging`](tracks/packaging.md) | الواجهة داخل الملف التنفيذي، ووثيقة التثبيت | مدموج |
| 8 | [`server-tail`](tracks/server-tail.md) | إغلاق القاعدة عند الإيقاف، والنسخ في Docker، وتتمات الوثائق | مدموج |
| 8 | [`release-check`](tracks/release-check.md) | تشغيل الإصدار كاملاً من الملف التنفيذي ومن Docker بعد الهوية الجديدة، وقياس الذاكرة | مدموج |
| 8 | [`web-last`](tracks/web-last.md) | عيوب الواجهة من فحص الإصدار: تلميح الرسم في الجوال، ووقت التنفيذ في قائمة الأعمدة، وأيقونة التبويب، وجدول المستعرض | مدموج |
| 8 | [`web-ends`](tracks/web-ends.md) | رابط الرجوع في كل صفحة "غير موجود" | مدموج |
| 2.7 | [`store-layout`](tracks/store-layout.md) | حقلا شكل اللوحة وارتفاع البطاقة من SQLite حتى الـAPI ونقل Metabase | مدموج |
| 2.7 | [`web-design`](tracks/web-design.md) | الهوية البصرية الجديدة على الواجهة كلها، وشكل اللوحة وارتفاع البطاقة | مدموج |
| 2.7 | [`web-fixes`](tracks/web-fixes.md) | أعمدة زمنية رأسية، وقص القيم الطويلة في الجدول، وأدوات بطاقة المؤشر في الجوال | مدموج |
| 2.8 | [`web-format`](tracks/web-format.md) | فاصل الآلاف في كل رقم، ورمز الريال لأعمدة المبالغ، ولوحة ألوان ثابتة للرسوم | مدموج |
| 2.9 | [`web-cards`](tracks/web-cards.md) | أدوات البطاقة خلف زر واحد في الجوال، وتسميات المحور الأفقي بلا ميل | مدموج |
| 2.9 | [`web-craft`](tracks/web-craft.md) | لاتيني غير مذيّل، وقوائم أعمدة المحرر، وتواريخ عربية في الرسوم (مقارنة المؤشر انتقلت إلى `web-tidy`) | مدموج |
| 2.9 | [`web-tidy`](tracks/web-tidy.md) | وحدة الصف 174px لتظهر مقارنة المؤشر، ورأس العمود الرقمي فوق أرقامه، والتاريخ والوقت بلا "T" | مدموج |
| 2.9 | [`web-axis`](tracks/web-axis.md) | المحور الرأسي بست تسميات على الأكثر وبخطوات مدوّرة | مدموج |
| 2.9 | [`web-axis-unit`](tracks/web-axis-unit.md) | وحدة واحدة لكل تسميات المحور الرأسي | مدموج |
| 2.9 | [`web-narrow`](tracks/web-narrow.md) | قائمة الأعمدة على سطرين في الخلية الضيقة، والعربية داخل خط الأرقام | مدموج |
| المحرر | [`web-workbench`](tracks/web-workbench.md) | محرر البطاقة منضدة: عمود إعدادات، والاستعلام، والبطاقة بمقاسها الحقيقي في صفها | مدموج |
| المحرر | [`web-bench-fix`](tracks/web-bench-fix.md) | المحرر بلا الشجرة الجانبية على الحاسوب، والاستعلام لا يلتف | مدموج |
| المحرر | [`web-fit`](tracks/web-fit.md) | تبويب "الصفوف" في المحرر يرسم صفوفه، وهيكل التحميل للقائمة الضيقة، والرسم في بطاقة بصف واحد | مدموج |
| 2.12 | [`web-clean`](tracks/web-clean.md) | SQL في محرر البطاقة وحده، ولا رمز خطأ تقني في الواجهة | مدموج |
| 2.13 | [`multi-project-store`](tracks/multi-project-store.md) | البطاقة تحمل مشروعها: المخزن والخادم والصلاحية | مدموج |
| 2.13 | [`multi-project-web`](tracks/multi-project-web.md) | اختيار المشروع في محرر البطاقة، وحالة "لا صلاحية" للبطاقة | مدموج |
| أدوات | `check-rules` | فحوص آلية لقواعد AGENTS.md داخل `just check` | مدموج |
| إصلاحات | [`web-switcher`](tracks/web-switcher.md) | مبدّل المشروع يتبع اللوحة في محرر اللوحة ومحرر البطاقة | مدموج |
| v2 | [`design-arrange`](tracks/design-arrange.md) | تصميم: ترتيب البطاقات وتغيير حجمها على اللوحة مباشرة | تصميم v2، مدموج |
| v2 | [`design-find`](tracks/design-find.md) | تصميم: بحث ⌘K، وزر "جديد"، وفلتر الفترة الجاهز | تصميم v2، مدموج |
| v2 | [`design-identity`](tracks/design-identity.md) | تصميم: شاشة إعدادات هوية المؤسسة | تصميم v2، مدموج |
| v2 | [`design-querylog`](tracks/design-querylog.md) | تصميم: شاشة سجل الاستعلامات | تصميم v2، مدموج |
| v2 | [`design-roles`](tracks/design-roles.md) | تصميم: أدوار يكتبها المدير بمنح على المجلدات وقواعد البيانات، وما يراه من يبني | تصميم v2، مدموج |
| v2 | [`design-schedule`](tracks/design-schedule.md) | تصميم: التقارير المجدولة (لوحة تصل إلى أشخاص في موعد ثابت) | تصميم v2، مدموج |
| v2 | [`design-clean`](tracks/design-clean.md) | تصميم: الصفحات المرجعية بلا SQL ظاهر (الخطة 2.12) | تصميم v2، مدموج |
| v2 | [`design-tabs`](tracks/design-tabs.md) | تصميم: تبويبات اللوحة وبطاقات النص والعناوين | تصميم v2، مدموج |
| v2 | [`design-charts`](tracks/design-charts.md) | تصميم: أنواع الرسم الجديدة (مقارنة، وأعمدة أفقية، ومركّب، وقمع، وعدّاد وتقدم) | تصميم v2، مدموج |
| v2 | [`design-filter-values`](tracks/design-filter-values.md) | تصميم: قائمة قيم الفلتر من القاعدة | تصميم v2، مدموج |
| v2 | [`design-builder`](tracks/design-builder.md) | تصميم: منشئ الأسئلة بلا كتابة SQL (الخطة 2.15) | تصميم v2، مدموج |
| v2 | [`design-drill`](tracks/design-drill.md) | تصميم: النقر على الرسم يفلتر اللوحة أو يفتح الصفوف | تصميم v2، مدموج |
| v2 | [`design-alerts`](tracks/design-alerts.md) | تصميم: تنبيه بالبريد حين يتجاوز رقم حداً | تصميم v2، مدموج |
| v2 | [`design-share`](tracks/design-share.md) | تصميم: تصدير Excel وPDF، ورابط مشاركة عام للوحة | تصميم v2، مدموج |
| v2 | [`design-rare-charts`](tracks/design-rare-charts.md) | تصميم: Sankey والشلال والخريطة والجدول المحوري | تصميم v2، مدموج |
| v2 | [`design-navigation`](tracks/design-navigation.md) | تصميم: التنقل كله، والرئيسية، وتصفح كل المشاريع، وصفحة الإعدادات ([المراجعة](reports/ux-review.md)) | تصميم v2، مدموج |
| v2 | [`design-nav-fix`](tracks/design-nav-fix.md) | تصميم: إزالة التكرار بين القائمة الجانبية والصفحة، وصفحات تصفح بلا شكل الجداول (ملاحظات المالك) | تصميم v2، مدموج |
| v2 | [`nav-store`](tracks/nav-store.md) | التنقل: المفضلة وآخر ما فُتح ومصغّرات اللوحات ونقل اللوحة وشكل البطاقات للمؤسسة، في الخادم (الخطة 2.26) | v2، مدموج |
| v2 | [`nav-shell`](tracks/nav-shell.md) | التنقل: شريط الأقسام والعمود، والإعدادات تحت `/settings`، وخريطة البيانات، وتحويل الروابط القديمة | v2، مدموج |
| v2 | [`nav-browse`](tracks/nav-browse.md) | التنقل: الرئيسية وصفحات التصفح بالمصغّرات، والمفضلة، وإدارة المجلدات واللوحات من مكانها | v2، مدموج |
| v2 | [`nav-period`](tracks/nav-period.md) | فلتر الفترة الجاهز فوق فلتري التاريخ، والتواريخ النسبية في كل تشغيل | v2، مدموج |
| v2 | [`nav-fix`](tracks/nav-fix.md) | التنقل: وصف اللوحة، وترتيب المجلدات، والتواريخ النسبية في العرض، و`?peek=1` لآخر ما فُتح | v2، مدموج |
| v2 | [`nav-sidebar`](tracks/nav-sidebar.md) | التنقل: قائمة جانبية واحدة دائمة على طريقة Metabase (طلب المالك بعد تجربة البناء الأول) | v2، مدموج |
| v2 | [`find-server`](tracks/find-server.md) | البحث: فهرس واحد بالأسماء المسموحة (الخطة 2.30) ([التقرير](reports/find-server.md)) | v2، مدموج |
| v2 | [`find-web`](tracks/find-web.md) | البحث ⌘K وزر "جديد" في الواجهة | v2، مدموج |
| v2 | [`identity-server`](tracks/identity-server.md) | الهوية: الحفظ والشعاران وحساب الألوان والصفحة الأولى، وترحيل 013 ([التقرير](reports/identity-server.md)) | v2، مدموج |
| v2 | [`identity-web`](tracks/identity-web.md) | الهوية: شاشة الإعدادات، والهوية في الشريط والدخول والرسوم ([التقرير](reports/identity-web.md)) | v2، مدموج |
| v2 | [`querylog-server`](tracks/querylog-server.md) | سجل الاستعلامات: المسارات وقواعد الانتباه ([التقرير](reports/querylog-server.md)) | v2، مدموج |
| v2 | [`querylog-web`](tracks/querylog-web.md) | سجل الاستعلامات: الشاشة ([التقرير](reports/querylog-web.md)) | v2، مدموج |
| v2 | `identity-letter` | الهوية: حرف الشعار الافتراضي ([التقرير](reports/identity-letter.md)) | v2، مدموج |
| v2 | [`split-core`](tracks/split-core.md) | المشاريع منفصلة عن قواعد البيانات: مجلدات متداخلة، وصلاحيات بالمجلد والقاعدة، والواجهة (الخطة 2.31) | v2، مدموج |
| v2 | [`split-import`](tracks/split-import.md) | أداة النقل: مجموعات Metabase مشاريع ومجلدات متداخلة | ينتظر |
| v2 | [`role-store`](tracks/role-store.md) | الأدوار المكتوبة: المخزن، والصلاحيات الفعلية، ومولّد SQL على الخادم (الخطة 2.28) | v2، مدموج |
| v2 | [`role-server`](tracks/role-server.md) | الأدوار المكتوبة: الخادم، فحص "يبني" والأقفال ومنع SQL من غير المدير، ومساراتها (الخطة 2.28). بلا شاشة بعد | v2، مدموج |
| v2 | [`role-web`](tracks/role-web.md) | الأدوار المكتوبة: شاشات المدير (الأدوار ومحررها، واختيار الدور في الأشخاص، وصلاحيات الشخص)، ومستلمو البريد من الخادم | v2، مدموج |
| v2 | [`role-build-web`](tracks/role-build-web.md) | الأدوار المكتوبة: ما يراه من يبني (أدوات البناء، والأقفال بجملتها، ومحرر البطاقة بلا SQL) ([التقرير](reports/role-build-web.md)) | v2، مدموج |
| v2 | [`parity-census`](tracks/parity-census.md) | قياس: التصدير وأداة القياس يعدّان أسئلة الواجهة وأنواع الرسم والتبويبات والفلاتر قبل بناء المطابقة | v2، مدموج |
| v2 | [`store-tabs`](tracks/store-tabs.md) | تبويبات اللوحة وبطاقات النص والعناوين وأنواع الرسم الجديدة: المخزن والخادم | v2، مدموج |
| v2 | [`web-tabs`](tracks/web-tabs.md) | تبويبات اللوحة وبطاقات النص والعناوين في الواجهة | v2، مدموج |
| v2 | [`web-chart-types`](tracks/web-chart-types.md) | خمسة أنواع رسم جديدة والمؤشر مع المقارنة | v2، مدموج |
| v2 | [`server-filter-values`](tracks/server-filter-values.md) | قائمة قيم الفلتر من القاعدة: الخادم | v2، مدموج |
| v2 | [`web-filter-values`](tracks/web-filter-values.md) | قائمة قيم الفلتر من القاعدة: الواجهة | v2، مدموج |
| v2 | [`server-fixes`](tracks/server-fixes.md) | إصلاحات الخادم بعد بناء التبويبات وقيم الفلتر | v2، مدموج |
| v2 | [`web-auto-axes`](tracks/web-auto-axes.md) | محاور الرسم الفارغة تُختار تلقائياً من أعمدة النتيجة | v2، مدموج |
| v2 | [`web-leftovers`](tracks/web-leftovers.md) | تتمات الواجهة: منضدة قيم الفلتر، وتسمية القيمة المختارة، وهيكل تحميل التبويبات | v2، مدموج |
| v2 | [`import-parity`](tracks/import-parity.md) | أداة النقل تنقل التبويبات وبطاقات النص وأنواع الرسم الجديدة ومصادر قيم الفلتر | v2، مدموج |
| v2 | [`import-mbql`](tracks/import-mbql.md) | أداة النقل تترجم أسئلة Metabase المبنية بالواجهة إلى SQL | v2، مدموج |
| v2 | [`import-mbql-joins`](tracks/import-mbql-joins.md) | تكملة الترجمة: حالات الربط وأعمدة JSON والجداول المؤرشفة التي ظهرت في التصدير الحقيقي | v2، مدموج |
| v2 | [`web-pie-total`](tracks/web-pie-total.md) | الدائرة حلقة وفي وسطها المجموع، كما في Metabase | v2، مدموج |
| v2 | [`web-pie-legend`](tracks/web-pie-legend.md) | أسماء الدائرة ونسبها بجانب الحلقة حين تتسع البطاقة | v2، مدموج |
| v2 | [`release-ci`](tracks/release-ci.md) | كل إصدار يبني صورة Docker وملفاً تنفيذياً لـLinux على amd64 وarm64 | v2، مدموج |
| v2 | [`release-prerelease`](tracks/release-prerelease.md) | النسخة التجريبية لا تأخذ وسم `latest` في الصورة ولا "Latest" في GitHub | v2، مدموج |
| v2 | [`web-i18n`](tracks/web-i18n.md) | الواجهة بالإنجليزية، ومبدّل اللغة، وملف اللغة المختارة وحده يُحمَّل | v2، مدموج |
| v2 | [`web-i18n-tail`](tracks/web-i18n-tail.md) | تتمة اللغات: ربط القوائم والأحجام بلغة الصفحة | v2، مدموج |
| v2 | [`design-setup`](tracks/design-setup.md) | تصميم: الإعداد الأول وصفحة الدخول بكلمة مرور | تصميم v2، مدموج |
| v2 | [`server-password`](tracks/server-password.md) | الإعداد الأول والدخول بكلمة مرور: الخادم | v2، مدموج |
| v2 | [`server-password-fix`](tracks/server-password-fix.md) | عدّاد المحاولات بحد 1000 بريد، وhash كلمة المرور لا يظهر في السجل | v2، مدموج |
| v2 | [`web-password`](tracks/web-password.md) | الإعداد الأول والدخول بكلمة مرور: الواجهة | v2، مدموج |
| v2 | [`engine-postgres`](tracks/engine-postgres.md) | قواعد PostgreSQL بجانب MySQL وMariaDB | v2، مدموج |
| v2 | [`web-drill-filter`](tracks/web-drill-filter.md) | النقر على الرسم يفلتر اللوحة | v2، مدموج |
| v2 | [`builder-sql`](tracks/builder-sql.md) | منشئ الأسئلة: توليد SQL من التعريف في المتصفح | v2، مدموج |
| v2 | [`db-server`](tracks/db-server.md) | قاعدة المشروع من شاشة الإدارة: الخادم، وكلمة القاعدة مشفّرة | v2، مدموج |
| v2 | [`db-web`](tracks/db-web.md) | قاعدة المشروع من شاشة الإدارة: الواجهة | v2، مدموج |
| v2 | [`mem-argon2`](tracks/mem-argon2.md) | الذاكرة تحت 50 MB بعد الدخول بكلمة مرور: عتبة `mmap` ثابتة في الصورة ووحدة systemd | v2، مدموج |
| v2 | [`builder-store`](tracks/builder-store.md) | منشئ الأسئلة: حفظ التعريف وأسماء الأعمدة في الخادم | v2، مدموج |
| v2 | [`builder-explorer`](tracks/builder-explorer.md) | أسماء الأعمدة وزر المنشئ في مستعرض الجداول | v2، مدموج |
| v2 | [`drill-server`](tracks/drill-server.md) | النقر على الرسم يفتح صفوف التفصيل: الخادم | v2، مدموج |
| v2 | [`drill-web`](tracks/drill-web.md) | النقر على الرسم يفتح صفوف التفصيل: الواجهة | v2، مدموج |
| v2 | [`share-pdf`](tracks/share-pdf.md) | تصدير PDF للبطاقة واللوحة، وقائمة التنزيل | v2، مدموج |
| v2 | [`share-xlsx`](tracks/share-xlsx.md) | تصدير Excel من الخادم صفاً صفاً، وخياره في الواجهة | v2، مدموج |
| v2 | [`builder-web`](tracks/builder-web.md) | منشئ الأسئلة في محرر البطاقة | v2، مدموج |
| v2 | [`builder-import`](tracks/builder-import.md) | البطاقات المنقولة من Metabase تُفتح في المنشئ، والأسماء منه | v2، مدموج |
| v2 | [`builder-fixes`](tracks/builder-fixes.md) | ما بقي من المنشئ والأسماء بعد المراجعة | v2، مدموج |
| v2 | [`db-import`](tracks/db-import.md) | أداة النقل تنشئ مشروعاً لكل قاعدة في Metabase، والمدير يُدخل كلمة المرور فقط | v2، مدموج |
| v2 | `db-export-paste` | سكربت تصدير Metabase يسأل سؤالاً واحداً يقبل الجلسة أو مفتاح API | v2، مدموج |
| v2 | [`import-mbql-tail`](tracks/import-mbql-tail.md) | آخر الأسئلة المبنية بالواجهة في أداة النقل | v2، مدموج |
| v2 | [`import-mbql-last`](tracks/import-mbql-last.md) | الربط الذي يضيف أعمدة مع حقول أو تعابير في أداة النقل، بترتيب Metabase | v2، مدموج |
| v2 | [`share-links`](tracks/share-links.md) | الرابط العام للوحة: الخادم، وأداة النقل تعدّ لوحات Metabase العامة | v2، مدموج |
| v2 | [`share-links-web`](tracks/share-links-web.md) | الرابط العام للوحة: الواجهة، وصفحة اللوحة العامة، وقائمة الروابط في الإدارة | v2، مدموج |
| v2 | [`alert-server`](tracks/alert-server.md) | أساس البريد والتنبيهات في الخادم: إعداد SMTP، والفحص الدوري، والإرسال | v2، مدموج |
| v2 | [`alert-web`](tracks/alert-web.md) | التنبيهات في الواجهة: إنشاؤها من البطاقة، وقائمتها في الإدارة، وإعداد البريد | v2، مدموج |
| v2 | [`alert-reports-server`](tracks/alert-reports-server.md) | التقارير المجدولة: الخادم | v2، مدموج |
| v2 | [`alert-reports-web`](tracks/alert-reports-web.md) | التقارير المجدولة: الواجهة | v2، مدموج |
| v2 | [`alert-fields`](tracks/alert-fields.md) | التنبيه يحمل عنوان بطاقته ولوحته وتسميات فلاتره | v2، مدموج |
| v2 | [`alert-import`](tracks/alert-import.md) | أداة النقل تنقل تنبيهات Metabase واشتراكات لوحاته موقوفة | v2، مدموج |
| v2 | [`alert-fixes`](tracks/alert-fixes.md) | التقارير والتنبيهات: الفلتر المحذوف، وإشارة التوقيت، وخيارات الاشتراك في سكربت التصدير | v2، مدموج |
| v2 | `sec-review` | مراجعة أمان مستقلة، وفحص المكتبات مع كل push، و`SECURITY.md` | v2، مدموج |
| v2 | [`sec-password-host`](tracks/sec-password-host.md) | إصلاح أمان: تغيير عنوان القاعدة يطلب كلمة مرورها من جديد | v2، مدموج |
| v2 | [`sec-pg-functions`](tracks/sec-pg-functions.md) | إصلاح أمان: الحارس يرفض دوال PostgreSQL التي تقرأ جدولاً بالاسم أو تشغّل SQL من نص | v2، مدموج |
| v2 | [`sec-session-mode`](tracks/sec-session-mode.md) | إصلاح أمان: مِجهَر يضبط طريقة قراءة النصوص في كل اتصال، فيطابق الحارسُ القاعدة | v2، مدموج |
| v2 | [`sec-sqlx-log`](tracks/sec-sqlx-log.md) | إصلاح أمان: لا يُكتب نص الاستعلام البطيء في السجل | v2، مدموج |
| v2 | [`sec-csv-separator`](tracks/sec-csv-separator.md) | إصلاح أمان: حماية CSV من الصيغ بعد `;` أو سطر جديد في الخلية | v2، مدموج |
| v2 | `sec-v2` | تقوية قبل 2.0.0: النقر المطفأ لا يفتح الصفوف، وقفل نقل اللوحة وأسماء الفلاتر حيث كتب المدير SQL، وتعابير البطاقة على قاعدتها وجدولها، وفحص SVG أشد مع `sandbox` ([التقرير](reports/sec-v2.md)) | v2، مدموج |
| v2 | [`fix-release`](reports/fix-release.md) | إصلاح قبل 2.0.0: الخادم يرفض سؤالاً فيه تلخيص وترتيب بعمود عادي (كان يُحفظ ثم يفشل تشغيله على MySQL)، وقياس الذاكرة على macOS وLinux | v2، مدموج |
| v2 | [`ui-notes`](tracks/ui-notes.md) | ملاحظات المالك: سهم المشاريع والمجلدات، و"الهوية والمظهر"، وصفحة القواعد `/data` ([التقرير](reports/ui-notes.md)) | v2، مدموج |
| 2.1 | [`perm-server`](tracks/perm-server.md) | الصلاحيات: دور واحد لكل شخص والصلاحيات كلها فيه، وترحيل 015 ([التقرير](reports/perm-server.md)) | 2.1، مدموج |
| 2.1 | [`perm-web`](tracks/perm-web.md) | الصلاحيات: صفحة واحدة "الأشخاص والصلاحيات" ([التقرير](reports/perm-web.md)) | 2.1، مدموج |
| 2.1 | [`perm-sec`](tracks/perm-sec.md) | الصلاحيات: مراجعة الأمان، 12 إصلاحاً منها الحارس ([التقرير](reports/perm-sec.md)) | 2.1، مدموج |
| 2.1 | `install-easy` | تثبيت بأمر واحد بلا ملف إعدادات: الخادم ينشئ مفتاح كلمات المرور في `secret.key` بجانب قاعدته، والبدء السريع في README للمتصفح وحده، وما يُنسخ احتياطياً ([التقرير](reports/install-easy.md)) | 2.1، مدموج |
| 2.34 | [`sqlite-engine`](tracks/sqlite-engine.md) | قواعد SQLite: المحرك يفتح الملف للقراءة فقط ولا ينشئه، وحارس بقواعد SQLite، وقطع الاستعلام عند مهلته من SQLite نفسه، وحد ذاكرة للعملية ([التقرير](reports/sqlite-engine.md)) | 2.34، مدموج |
| 2.34 | [`sqlite-server`](tracks/sqlite-server.md) | قواعد SQLite: إضافتها من الشاشة (متغير بيئة و`main`)، واختبار خادم حقيقي لتشغيلها وتصديرها ومستعرضها وتنبيهاتها ورابطها العام، وقسم في دليل التثبيت، ومراجعة أمان دفاعية بثمانية إصلاحات ([التقرير](reports/sqlite-server.md)) | 2.34، مدموج |
| 2.35 | [`mbimport-command`](tracks/mbimport-command.md) | النقل من Metabase بأمر واحد داخل الحاوية: `mijhar import-metabase`، يقرأ من Metabase ويرشّح بقواعد سكربت التصدير نفسها وينقل والخادم شغّال ([التقرير](reports/mbimport-command.md)) | 2.35، مدموج |
| 2.34 | [`sqlite-authorizer`](tracks/sqlite-authorizer.md) | قواعد SQLite: حاجز ثانٍ داخل SQLite نفسه، authorizer يرفض كل ما ليس قراءة (`ATTACH` و`VACUUM INTO` و`PRAGMA` وكل كتابة والدوال الممنوعة) وحدود لكل اتصال، و`libsqlite3-sys` تبعيةً مباشرة بموافقة المالك ([التقرير](reports/sqlite-authorizer.md)) | 2.34، مدموج |
| 2.36 | [`oidc-auto-create`](tracks/oidc-auto-create.md) | إنشاء الحساب عند أول دخول بـGoogle أو أي مزوّد OIDC: صفحة "الإعدادات › تسجيل الدخول" فيها النطاقات المسموحة والمفتاح (مُطفأ افتراضياً)، وقائمة `ALLOWED_EMAIL_DOMAINS` تغلب إن ضُبطت، والحساب الجديد على دور "مشاهد" الفارغ ولا يكون مديراً، ومراجعة أمان دفاعية ([التقرير](reports/oidc-auto-create.md)) | 2.36، مدموج |
| 1.0 | `sec-backport-1.0` | الإصلاحات 3 و4 و5 في فرع `release/1.0`، إصدار 1.0.3 | مدموج في `release/1.0` |
| 2.3 | `sql-entry` | زر "استعلام SQL" في قائمة "جديد" وفي صفحة القاعدة ([التقرير](reports/sql-entry.md)) | 2.3، مدموج |
