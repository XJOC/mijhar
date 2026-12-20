# تحليلات مجهر ٢٫١٢٫٠

اعتمد المالك في ٢٠ ديسمبر ٢٠٢٦ تنفيذ الميزات الست من وثائق docs/design في إصدار واحد ومراجعة التصميم المستقلة ثم نشر الإصدار بعد نجاح الفحوص. هذه شرائح داخل مسار إصدار واحد track/analytics-212 من v2.11.0، كل دور في محادثة Codex مستقلة. المدير يملك هذا الملف وتقرير docs/reports/analytics-212.md والتجميع والفحوص والتسليم. توثّق كل محادثة ما اختبرته، يبدأ الكود باختبار يصف الفشل. لا كود استباقي أو مكتبات إضافية أو تعديل ملفات الآخرين. لا تشغيل بيانات حقيقية أو تعديل تثبيت المستخدم أو ملفات خارج مجلد المسار. لا تُخفّض حقوق الوصول ولا تُعطى صلاحية بالربط، وتبقى قواعد ٢٫١١ للمنع ومراجعة الإذن. المراجعة البصرية على شاشات المنتج مع اعتماد مستقل بعد الأدلة، دون أي نافذة. يُصرّح للمدير just check وjust test-db وjust mem وjust mem-linux مع عينات معزولة مولدة وقواعد مؤقتة. لا بناء للإصدار للمساهمين.
تبدأ المسارات النسبية E من crates/bi-engine/src و S من crates/bi-server/src و D من crates/bi-store/src و F من frontend/src/features و C من F dashboards/charts. لا تعديل مركزي لملفات الترجمة أو تسجيل الوحدات إلا بتكليف صريح. إن احتيج لتوسيع فاذكر بدقة المسار والسبب.


## filter-guard — محرك ربط المنطقة بالمدينة
الملفات المعتمدة فقط E guard.rs وguard/linked.rs وguard/linked_tests.rs

نفّذ شريحة المحرك المحددة في docs/design/linked-filters-acceptance.md باختبار رفض الشرط الزائد أولاً، مع اللهجات والتسميات. وفر دالة عامة عبر guard لفحص الزوج وبناء استعلام الابن الآمن مع موضع قيمة مرتبطة، لا تضمين قيمة خام. وثق العقد المقترح سريعًا في target/pm/filter-guard.txt.


## link-transform — تحويل قيم النقر إلى الوجهة
الملفات المعتمدة فقط F dashboards/{boardLink.ts,boardLink.test.ts,drill.test.tsx}

نفذ شريحة التحويل النقي الأخيرة في docs/design/board-links.md، مع أنواع الفلاتر القائمة. وثق العقد فورًا للزملاء في target/pm/link-transform.txt.


## model-eligibility — أهلية نماذج البيانات
الملفات المعتمدة فقط S routes/{questions.rs,questions/model_source.rs,build_tests/builder_grants.rs}

نفذ آخر شريحة موصوفة في docs/design/data-models.md، افصل فحص أهلية تعريف المنشئ والسحب. اسمح باستدعاء المساعدة داخل الخادم. سجّل أيضًا pub(crate) mod metric; في questions.rs لزميل المقياس. اكتب العقد سريعًا في target/pm/model-eligibility.txt.


## metric-formula — تعريف المقياس والحساب
الملفات المعتمدة فقط S routes/questions/{metric.rs,metric/expression.rs,metric/tests.rs}

نفذ آخر شريحة في docs/design/shared-metrics.md باختبار فرق الوحدات أولاً. يسجل زميلك الوحدة metric في questions.rs. استخدم تعبيرات المنشئ الحقيقية، وافصل التحقق والتجميع. وثق العقد سريعاً في target/pm/metric-formula.txt.


## time-math — حساب مقارنة الأيام المدنية
الملفات المعتمدة فقط C kpiPeriods.ts وkpiPeriods.test.ts وkpiSeries.ts وkpiSeries.test.ts

نفذ شريحة الحساب في docs/design/time-compare.md، تشمل الحدود وكل حالات البيانات المفقودة والصفر والكبيسة. اكتب عقد الدوال والخيارات سريعًا في target/pm/time-math.txt.


## pivot-tree — شجرة المحوري والإجماليات
الملفات المعتمدة فقط C pivotLevels.ts وpivotLevels.test.ts وpivot.ts

نفذ شريحة الشجرة المحدودة في docs/design/pivot-levels.md وفق متجهات المثال دون جمع أعداد مميزة. وثق صيغة إدخال النتيجة وآلية الاستخدام سريعًا في target/pm/pivot-tree.txt.
