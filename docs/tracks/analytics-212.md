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
## plan-filters — تحليل تكامل الفلاتر المترابطة
الملفات المعتمدة فقط target/pm/plan-filters.md فقط مؤقت

بصفتك محلل دمج مستقل اقرأ docs/design/linked-filters.md وشيفرة مجهر وواجهاته الفعلية. ضع خطة تنفيذ محددة بالملفات والعقود والاختبارات من التخزين إلى الواجهة والقنوات بما يحقق جميع الشروط بأبسط مسار آمن. في المجلد target/pm اكتب plan-filters.md في ٦٠ سطرًا أو أقل، ركّز على نقاط الربط الدقيقة والقرارات التي يحتاجها المدير. المنفذون ينفذون الشريحة الأولى في الوثيقة الآن. النماذج والمقاييس تتشاركان فهرسًا على الأسئلة، نسعى لإعادة استخدام تجميع المنشئ والصلاحيات والجدولة. لا كود أو اختبارات.


## plan-links — تحليل تكامل التنقل بين اللوحات
الملفات المعتمدة فقط target/pm/plan-links.md فقط مؤقت

بصفتك محلل دمج مستقل اقرأ docs/design/board-links.md وشيفرة مجهر وواجهاته الفعلية. ضع خطة تنفيذ محددة بالملفات والعقود والاختبارات من التخزين إلى الواجهة والقنوات بما يحقق جميع الشروط بأبسط مسار آمن. في المجلد target/pm اكتب plan-links.md في ٦٠ سطرًا أو أقل، ركّز على نقاط الربط الدقيقة والقرارات التي يحتاجها المدير. المنفذون ينفذون الشريحة الأولى في الوثيقة الآن. النماذج والمقاييس تتشاركان فهرسًا على الأسئلة، نسعى لإعادة استخدام تجميع المنشئ والصلاحيات والجدولة. لا كود أو اختبارات.


## plan-models — تحليل تكامل نماذج البيانات
الملفات المعتمدة فقط target/pm/plan-models.md فقط مؤقت

بصفتك محلل دمج مستقل اقرأ docs/design/data-models.md وشيفرة مجهر وواجهاته الفعلية. ضع خطة تنفيذ محددة بالملفات والعقود والاختبارات من التخزين إلى الواجهة والقنوات بما يحقق جميع الشروط بأبسط مسار آمن. في المجلد target/pm اكتب plan-models.md في ٦٠ سطرًا أو أقل، ركّز على نقاط الربط الدقيقة والقرارات التي يحتاجها المدير. المنفذون ينفذون الشريحة الأولى في الوثيقة الآن. النماذج والمقاييس تتشاركان فهرسًا على الأسئلة، نسعى لإعادة استخدام تجميع المنشئ والصلاحيات والجدولة. لا كود أو اختبارات.


## plan-metrics — تحليل تكامل المقاييس المشتركة
الملفات المعتمدة فقط target/pm/plan-metrics.md فقط مؤقت

بصفتك محلل دمج مستقل اقرأ docs/design/shared-metrics.md وشيفرة مجهر وواجهاته الفعلية. ضع خطة تنفيذ محددة بالملفات والعقود والاختبارات من التخزين إلى الواجهة والقنوات بما يحقق جميع الشروط بأبسط مسار آمن. في المجلد target/pm اكتب plan-metrics.md في ٦٠ سطرًا أو أقل، ركّز على نقاط الربط الدقيقة والقرارات التي يحتاجها المدير. المنفذون ينفذون الشريحة الأولى في الوثيقة الآن. النماذج والمقاييس تتشاركان فهرسًا على الأسئلة، نسعى لإعادة استخدام تجميع المنشئ والصلاحيات والجدولة. لا كود أو اختبارات.


## plan-time — تحليل تكامل مقارنة الفترات
الملفات المعتمدة فقط target/pm/plan-time.md فقط مؤقت

بصفتك محلل دمج مستقل اقرأ docs/design/time-compare.md وشيفرة مجهر وواجهاته الفعلية. ضع خطة تنفيذ محددة بالملفات والعقود والاختبارات من التخزين إلى الواجهة والقنوات بما يحقق جميع الشروط بأبسط مسار آمن. في المجلد target/pm اكتب plan-time.md في ٦٠ سطرًا أو أقل، ركّز على نقاط الربط الدقيقة والقرارات التي يحتاجها المدير. المنفذون ينفذون الشريحة الأولى في الوثيقة الآن. النماذج والمقاييس تتشاركان فهرسًا على الأسئلة، نسعى لإعادة استخدام تجميع المنشئ والصلاحيات والجدولة. لا كود أو اختبارات.


## plan-pivot — تحليل تكامل المحوري متعدد المستويات
الملفات المعتمدة فقط target/pm/plan-pivot.md فقط مؤقت

بصفتك محلل دمج مستقل اقرأ docs/design/pivot-levels.md وشيفرة مجهر وواجهاته الفعلية. ضع خطة تنفيذ محددة بالملفات والعقود والاختبارات من التخزين إلى الواجهة والقنوات بما يحقق جميع الشروط بأبسط مسار آمن. في المجلد target/pm اكتب plan-pivot.md في ٦٠ سطرًا أو أقل، ركّز على نقاط الربط الدقيقة والقرارات التي يحتاجها المدير. المنفذون ينفذون الشريحة الأولى في الوثيقة الآن. النماذج والمقاييس تتشاركان فهرسًا على الأسئلة، نسعى لإعادة استخدام تجميع المنشئ والصلاحيات والجدولة. لا كود أو اختبارات.
## design-filters — مراجع التصميم المستقل — الفلاتر المترابطة
الملفات المعتمدة فقط target/pm/design-filters.md وtarget/qa-filters/visual.py وأخيرًا docs/reports/analytics-filters-design.md

أنت مراجع تصميم مستقل عن المنفذ. ابدأ بكتابة شروط قبول مختصرة على مسارات المنتج لكل نقطة مرئية في docs/design/linked-filters.md كما ينص القسم ٤ وdocs/design/review.md في target/pm/design-filters.md. أهداف واضحة من النظرة الأولى، أزرار وحقول كبيرة، تفاصيل متدرجة، اكتب متطلبات UI محددة وبيانات تجريبية للتحقق. السياق السابق يتضمن فقط نماذج، لا تمنح قبولاً عليها. لا تكتب visual.py أو التقرير الآن حتى أرسل لك عقد التنفيذ في الجولة التالية. لا تشغّل المتصفح.


## design-links — مراجع التصميم المستقل — التنقل بين اللوحات
الملفات المعتمدة فقط target/pm/design-links.md وtarget/qa-links/visual.py وأخيرًا docs/reports/analytics-links-design.md

أنت مراجع تصميم مستقل عن المنفذ. ابدأ بكتابة شروط قبول مختصرة على مسارات المنتج لكل نقطة مرئية في docs/design/board-links.md كما ينص القسم ٤ وdocs/design/review.md في target/pm/design-links.md. أهداف واضحة من النظرة الأولى، أزرار وحقول كبيرة، تفاصيل متدرجة، اكتب متطلبات UI محددة وبيانات تجريبية للتحقق. السياق السابق يتضمن فقط نماذج، لا تمنح قبولاً عليها. لا تكتب visual.py أو التقرير الآن حتى أرسل لك عقد التنفيذ في الجولة التالية. لا تشغّل المتصفح.


## design-models — مراجع التصميم المستقل — نماذج البيانات
الملفات المعتمدة فقط target/pm/design-models.md وtarget/qa-models/visual.py وأخيرًا docs/reports/analytics-models-design.md

أنت مراجع تصميم مستقل عن المنفذ. ابدأ بكتابة شروط قبول مختصرة على مسارات المنتج لكل نقطة مرئية في docs/design/data-models.md كما ينص القسم ٤ وdocs/design/review.md في target/pm/design-models.md. أهداف واضحة من النظرة الأولى، أزرار وحقول كبيرة، تفاصيل متدرجة، اكتب متطلبات UI محددة وبيانات تجريبية للتحقق. السياق السابق يتضمن فقط نماذج، لا تمنح قبولاً عليها. لا تكتب visual.py أو التقرير الآن حتى أرسل لك عقد التنفيذ في الجولة التالية. لا تشغّل المتصفح.


## design-metrics — مراجع التصميم المستقل — المقاييس المشتركة
الملفات المعتمدة فقط target/pm/design-metrics.md وtarget/qa-metrics/visual.py وأخيرًا docs/reports/analytics-metrics-design.md

أنت مراجع تصميم مستقل عن المنفذ. ابدأ بكتابة شروط قبول مختصرة على مسارات المنتج لكل نقطة مرئية في docs/design/shared-metrics.md كما ينص القسم ٤ وdocs/design/review.md في target/pm/design-metrics.md. أهداف واضحة من النظرة الأولى، أزرار وحقول كبيرة، تفاصيل متدرجة، اكتب متطلبات UI محددة وبيانات تجريبية للتحقق. السياق السابق يتضمن فقط نماذج، لا تمنح قبولاً عليها. لا تكتب visual.py أو التقرير الآن حتى أرسل لك عقد التنفيذ في الجولة التالية. لا تشغّل المتصفح.


## design-time — مراجع التصميم المستقل — مقارنة الفترات
الملفات المعتمدة فقط target/pm/design-time.md وtarget/qa-time/visual.py وأخيرًا docs/reports/analytics-time-design.md

أنت مراجع تصميم مستقل عن المنفذ. ابدأ بكتابة شروط قبول مختصرة على مسارات المنتج لكل نقطة مرئية في docs/design/time-compare.md كما ينص القسم ٤ وdocs/design/review.md في target/pm/design-time.md. أهداف واضحة من النظرة الأولى، أزرار وحقول كبيرة، تفاصيل متدرجة، اكتب متطلبات UI محددة وبيانات تجريبية للتحقق. السياق السابق يتضمن فقط نماذج، لا تمنح قبولاً عليها. لا تكتب visual.py أو التقرير الآن حتى أرسل لك عقد التنفيذ في الجولة التالية. لا تشغّل المتصفح.


## design-pivot — مراجع التصميم المستقل — المحوري متعدد المستويات
الملفات المعتمدة فقط target/pm/design-pivot.md وtarget/qa-pivot/visual.py وأخيرًا docs/reports/analytics-pivot-design.md

أنت مراجع تصميم مستقل عن المنفذ. ابدأ بكتابة شروط قبول مختصرة على مسارات المنتج لكل نقطة مرئية في docs/design/pivot-levels.md كما ينص القسم ٤ وdocs/design/review.md في target/pm/design-pivot.md. أهداف واضحة من النظرة الأولى، أزرار وحقول كبيرة، تفاصيل متدرجة، اكتب متطلبات UI محددة وبيانات تجريبية للتحقق. السياق السابق يتضمن فقط نماذج، لا تمنح قبولاً عليها. لا تكتب visual.py أو التقرير الآن حتى أرسل لك عقد التنفيذ في الجولة التالية. لا تشغّل المتصفح.
كل شرائح الواجهة الجديدة تكتب ترجمات عربية وإنجليزية بمفتاح علوي فريد بصيغة camelCase مطابق لاسم الشريحة ضمن ملف JSON لكل لغة في target/pm/<id>.{ar,en}.json ككائن مغلّف بالمفتاح، دون تغيير ملفات i18n المباشرة. سيجمعها دور مختص. اتّبع DESIGN.md وملاحظات target/pm/design-*.md، مع أزرار كبيرة ونص واضح وإخفاء التفاصيل حتى طلبها. عقد DashboardFilter الجديد هو depends_on?: string للأب على تعريف الابن. استعلام الابن على عنوان القيم الحالي بوسيط parent. يظل الخادم مرجع قبول العلاقة والنطاق.

## qa-kit — أدوات مراجعة الشاشات المعزولة
الملفات المعتمدة فقط target/qa/{shared.py,build.mjs,usage.md} فقط

صمم أدوات مؤقتة للفاحصين تحت target/qa. shared.py عبر Python playwright.sync_api قبل عزل HOME وTMPDIR، chromium.launch(channel="chrome",headless=True) بعزل كامل وشبكة محجوبة وcontext.route لكل طلب، موارد محلية من target/qa/dist فقط وواجهات تجريبية تعترضها دالة يمررها المراجع + افتراضات الجلسة واللغة والثيم. غط مصفوفة الجوال والحاسوب و200% إعادة تدفق، حفظ صور وقياسات. build.mjs يستخدم Vite node المحلي وReact وtailwind من node_modules القائمة root=frontend configFile:false envFile:false وcacheDir وoutDir داخل target/qa. وثق أمثلة للاستخدام في usage.md. لا تشغيل متصفح أو بناء.


## filter-wire — تخزين علاقة فلترين وتوافق الاستيراد
الملفات المعتمدة فقط D json_fields.rs (DashboardFilter فقط) وكل بنية DashboardFilter حرفية في crates وtools لإضافة depends_on: None فقط، وD filter_defaults.rs لاختبارات التوافق

أضف الحقل الاختياري depends_on: Option<String> بتوافق serde، وحدث كل البنى الحرفية فقط دون تغيير أي سلوك آخر. لا تغيّر VisualConfig أو ملفات TypeScript.


## filter-editor — تأليف خيارات مرتبطة على اللوحة
الملفات المعتمدة فقط F editor/{FilterWorkbench.tsx,FilterRow.tsx,FilterList.tsx,FiltersSection.tsx,useFilterDrafts.ts,linkedFilters.ts,linkedFilters.test.ts,LinkedFilter*.tsx,filters.ts,filters.test.ts} وtarget/pm/filter-editor.{ar,en}.json

نفذ واجهة إضافة وإزالة علاقة فلترين في لوحة فقط وفق docs/design/linked-filters*.md وtarget/pm/design-filters.md، والتحقق من الأشكال وقت التحرير والتسمية، دون إتاحة في الأسئلة، وتأكد من عدم فقد الخاصية في التحويل. إن لزم ملف توسيع حدده فورًا.


## filter-cache — عزل قوائم القيم والأب
الملفات المعتمدة فقط S query/cache.rs وquery/cache/linked*.rs

جهز كاشًا معزولاً لقوائم القيم المرتبطة في ResultCache يشمل المشروع ونطاق الهوية والمراجعة واللوحة والفلتر والأب ومراجعة العلاقة ويتبع حد الذاكرة والإبطال المشترك و٦٠ ثانية كحد أقصى. لا تخزين للمقطوع. اعتمد فصل المفاتيح عن المستقلة ولا تكسِر API القديمة. حدد عقد Rust فوراً في target/pm/filter-cache.txt لمنفذ الخادم.


## filter-fetch — جلب القيم التابعة عند الطلب
الملفات المعتمدة فقط F dashboards/{useFilterValues.ts,useFilterValues.test.ts,valueList.ts,valueList.test.ts} وfrontend/src/api/client.ts حصراً دالة طلب قائمة قيم الفلتر

أضف وسيط الأب الاختياري والتمييز في مفتاح الاستعلام مع النطاق وإيقاف التابع حتى وجود الأب ورفض النتائج المقتطعة وتحديث البيانات قبل ٦٠ ثانية للمرتبطين. طابق docs/design/linked-filters-acceptance.md واحتفظ بسلوك المستقل. أعلن توقيع الدوال للعميل في target/pm/filter-fetch.txt بسرعة.
## عقد روابط اللوحات

المرجع docs/design/board-links.md وtarget/pm/link-transform.txt. يضاف إلى VisualConfig اختياري board_link: BoardLink { dashboard_id:i64, column:String, target:String, filters:Vec<BoardLinkFilter> } وكل BoardLinkFilter {source:String,target:String}. لا اسم ولا URL. يرد للمستخدم المخوّل فقط. في شاشة القراءة يُستمد العنوان والحقول المصرح بها من جلب لوحة الوجهة القائمة مع peek=1 عند فتح قائمة العلامة فقط. يُفحص عند الضغط POST /widgets/{id}/board-link والجسم {column:string,value:string,filters:FilterValues} لفلاتر المصدر المطبّقة، يرد {dashboard_id:number,filters:FilterValues} للقيم المحوّلة فقط. خادم الروابط S routes/board_links.rs يسجله دور لاحق في routes/mod.rs ويسمي المعالج open. لا تمرير شهر إن لم يحدده المؤلف. يرفض أي ربط غير موثوق. افحص كل مسارات التسليم لا تسرّب المعرف أو حقول الوجهة. عقود الدوال في target/pm/<id>.txt فور البدء.

## link-save — صلاحية الوجهة عند الحفظ والقراءة
الملفات المعتمدة فقط S routes/{board_links.rs,board_links/access.rs,board_links/tests.rs,dashboards.rs,admin/widgets.rs,admin/widgets/{body,build,save,place}.rs}

نفذ التحقق من الربط عند الحفظ وقراءة اللوحة حسب عقد روابط اللوحات. سجل mod open; pub(super) use open::open; داخل board_links.rs للزميل، ولا تعدل ملفه. أنشئ مساعداً موحداً لاستيفاء حق الوجهة والاتساق مع المصدر أبلغ عنه فورًا في target/pm/link-save.txt. نسّق جسم البطاقة الآمن مع تحرير المقياس اللاحق.


## link-open — التحقق من انتقال المستخدم وقيمه
الملفات المعتمدة فقط S routes/board_links/{open.rs,open/*.rs}

نفذ معالج open وإعادة التحقق من القيم والمستخدم والعضوية بما فيها الديناميكية والافتراضيات، وقيم العلامة عبر المساعد المشترك من زميل link-save. راجع target/pm/link-save.txt عند وروده. لا تغلق عينيك عن الحالات المحجوبة أو المبتورة. وثّق إن احتجت كشف مساعد من filter_values.


## link-draft — اختيار لوحة الوجهة والحقول
الملفات المعتمدة فقط F editor/{ClickGroup.tsx,ClickGroup.test.tsx,BoardLink*.tsx,boardLink*.ts,rowsSource.ts,rowsSource.test.ts} وtarget/pm/link-draft.{ar,en}.json

نفذ محرر إعداد وجهة داخلية وقيم علامة وربط اختياري عبر ClickGroup. استخدم الوسائل الموجودة لتحديد اللوحة دون إتاحته للأسئلة أو العامة. راجع target/pm/design-links.md. أبلغ فوراً إن احتجت توسعة للموضع.


## link-menu — فتح الوجهة من قائمة الرسم
الملفات المعتمدة فقط F dashboards/{DrillProvider.tsx,MarkMenu.tsx,MarkMenu.test.tsx,MarkButton.tsx,drillContext.ts,drill.ts,BoardLink*.tsx,useBoardLink*.ts,boardJump*.ts} وfrontend/src/api/boardLink.ts وtarget/pm/link-menu.{ar,en}.json

نفذ رحلة الانتقال من علامة خام مع إجراء واضح وقائمة أفعال عبر تنقل التطبيق، والتراجع يحتفظ بتبويب المصدر وفلاتره. استعمل التحويل من زميل link-transform وPOST وpeek بالعقد. راجع target/pm/design-links.md. أبلغ إن احتجت توسيعًا.


## link-channels — حجب وجهات النقر عن القنوات العامة
الملفات المعتمدة فقط S routes/public/**/*.rs وS routes/public.rs إن وجد، وS routes/board_links/channels.rs وS assistant/**/*.rs لحجب board_link فقط

تتبّع كل مواضع تسليم visual_config عدا GET اللوحة للمستخدم المسجل الذي يملكه link-save. امنع تسرب board_link إلى الروابط العامة أو المساعد، مع اختبارات عدم التسريب، واذكر أي توسيع ضروري.
## عقد الفلاتر
اقرأ docs/design/linked-filters-acceptance.md وtarget/pm/plan-filters.md عند وروده. زوج واحد نصي مفرد في لوحة خاصة مع تحقق قبل التنفيذ ورفض عند غياب الدليل، لا توسيع صامت بعد خطأ قائمة. يتولى filter-server ملف S routes/filter_values.rs ويعلن pub(crate) mod linked; وmod pair; ويكشف pub(crate) use linked::{check_board, check_values}; يجعل دور تسجيل المسارات الوحدة filter_values مرئية pub(crate).
دور filter-save يوفّر في S routes/filter_values/pair.rs دالة pub(crate) async fn validate(state: &AppState, filters: &[DashboardFilter]) -> Result<(),AppError> تتحقق من التعريف وأنواع المفاتيح المصنفة وتوافق المصدر عند الحفظ. دور filter-server ينفذ في linked.rs دالتين pub(crate) async fn check_board(state:&AppState,user:&User,id:i64,values:&FilterValues) -> Result<(),AppError> (قراءة التعريف من المخزن ثم التحقق للمرتبطين فقط) وcheck_values بنفس التوقيع مع وسيط أخير names:&[String] للتحقق من العضوية الديناميكية لحقول الربط المحددة للوجهة وحدها بعد قيمها الافتراضية إضافة إلى check_board، يستخدمها link-open. تُفحص الصلاحيات قبل الكاش وعند الرد. إذا احتجت تعديل توقيع أخبر بسرعة في target/pm/<id>.txt.
في واجهة اللوحة يتولى filter-view كل التحقق وتغيير URL وتنسيق عرض الفلاتر، ومنفذ filter-fetch مسؤول عن الاستعلام ومفتاحه وفق target/pm/filter-fetch.txt.

## filter-save — سلامة تعريف العلاقة ومنع نقله للسؤال
الملفات المعتمدة فقط S routes/{filter_values/pair.rs,filter_values/pair/*.rs,admin/dashboards.rs,admin/dashboards/*.rs,admin/questions.rs,admin/questions/*.rs} وS query/filters.rs

نفذ التحقق عند حفظ اللوحة ومنع العلاقات في الأسئلة أو حذف طرف بما يكسرها وفحص صلاحيات الحفظ. وفر دالة validate المحددة. استفد من target/pm/filter-guard.txt.


## filter-server — تنفيذ قوائم مترابطة ودليل العضوية
الملفات المعتمدة فقط S routes/{filter_values.rs,filter_values/linked.rs,filter_values/linked/*.rs,filter_values/linked_tests.rs}

نفذ عقد الفلاتر والتحقق من العضوية قبل التسليم عند الطلب المباشر وطلب البيانات بحدود صارمة. اقرأ target/pm/filter-{cache,guard}.txt والتزم الحارس مع الربط. امنع التجاوز أو إعادة جلب غير محدودة. نسق مع link-open فورًا في target/pm/filter-server.txt.


## filter-data — التحقق قبل البطاقة والصفوف والتنزيل
الملفات المعتمدة فقط S routes/{widgets.rs,drill.rs,export/mod.rs,export/cards.rs,filter_values/data_tests.rs,drill_tests.rs} وإضافة mod data_tests; في S routes/filter_values.rs حصرا

استدع check_board للعلاقات على كل تشغيل أو تصدير موقّع بما فيه اللوحة والصفوف قبل أي كاش أو تنفيذ، احمِ من التبديل بين الفحص والتنفيذ واختبر. لا تعدل شيئا آخر في هذه المواضع.


## filter-pins — حماية التثبيت والجدولة من توسيع النتائج
الملفات المعتمدة فقط S query/{unattended.rs,saved_filter_tests.rs} وS routes/admin/{alerts/**/*.rs,schedules/**/*.rs,public_links.rs,public_links_tests/*.rs} وD repos/locks.rs فقط

نفذ منع تثبيت علاقة على العام أو التنبيه أو الجدولة ومنع تغيير لوحة مثبتة بما يكسر تثبيتها، وافحص سبل إعادة الاستخدام والآثار. لا تضعف التثبيت المستقل. عيّن في target/pm/filter-pins.txt أي مواضع يلزم دعم filter-save لها.


## filter-view — تأكيد المنطقة والمدينة قبل عرض اللوحة
الملفات المعتمدة فقط F dashboards/{DashboardContent.tsx,FilterBar.tsx,FilterField.tsx,ValueListFilter.tsx,filters.ts,filters.test.ts,linked*.ts,Linked*.tsx,useLinked*.ts} وtarget/pm/filter-view.{ar,en}.json

نفذ تدفق إدخال الفلاتر والتحقق وفق وثيقة القبول والحالات المتزامنة والسجل وتغيّر الصلاحية وحماية البيانات والإجراءات حتى الحسم. لا تكسر المستقل ولا تعرض بيانات سابقة. استخدم عقد filter-fetch.txt. اكتب في target/pm/filter-view.txt عقد الاختبار.
## توسعة الفلاتر
filter-wire يملك S rbac/locks.rs للتحقق من تطابق depends_on واختباره. filter-editor يملك F editor/filterInput.ts وF editor/ValuesSource.tsx لحفظ التبعية والتقييد. المعاينة غير المحفوظة تشرح أثر التقييد فقط، لا تنفذ استعلاما غير متحقق.
## i18n-join — دمج النصوص الثنائية ومراجعة وضوحها
الملفات المعتمدة فقط target/pm/messages.py وfrontend/src/i18n/{ar,en}.json فقط

صمم مشغلا محلياً مؤقتا target/pm/messages.py للمدير ينفذ من جذر المسار عبر python3 -B target/pm/messages.py ويجمع ملفات target/pm/*.{ar,en}.json المطابقة للشريحة فقط، تطابق اللغتين وتفرّد المفتاح وتسطح البنية لكائنات ar/en.json الحالية مع الحفاظ على التنسيق وكل سطر موجود. اسمح بتحديث المفاتيح التي أضافتها الشرائح فقط عند إعادة التشغيل. ارفض التعارض مع مفاتيح المنتج السابقة، وتأكد أن لا ملفات خارج المجلد. اختبر في target/pm دون قراءة أو كتابة خارج المسار. المدير سيشغله كلما توفرت نصوص.


## time-card — بطاقة المقارنة وشرح الفرق
الملفات المعتمدة فقط C PeriodComparison*.tsx وperiodComparison*.ts وtarget/pm/time-card.{ar,en}.json

اعمل مكوّناً فعلياً export function PeriodComparison({periods, money, decimals}: {periods: KpiPeriods; money:boolean; decimals:number}) في PeriodComparison.tsx لعرض جميع نواتج زمن المقارنة من kpiPeriods.ts وفق docs/design/time-compare.md وtarget/pm/design-time.md، مع اختبارات. دمجه في البطاقة سيتولاه زميل. ركز على بساطة الرقم الرئيسي والتفسير والاتجاه والحالات.


## pivot-grid — عرض الشجرة القابلة للطي
الملفات المعتمدة فقط C PivotLevelsGrid*.tsx وpivotLevelGrid*.ts وtarget/pm/pivot-grid.{ar,en}.json

نفذ مكون PivotLevelsGrid في PivotLevelsGrid.tsx قابل للتفاعل واختبارات على ناتج الدالة النقية المقبول من pivotLevels.ts وفق docs/design/pivot-levels.md وtarget/pm/design-pivot.md. اعرض المستويات والإجماليات والمفقود دون أي تجميع محلي. وثّق توقيع المكون في target/pm/pivot-grid.txt لمن سيربطه.


## time-review — تدقيق الحساب عند تغيّر التوقيت
الملفات المعتمدة فقط C kpiCalendar.test.ts فقط

بصفتك مختبرًا مستقلا اختبر تنفيذ kpiPeriods.ts الفعلي عند تغيّر التوقيت في مناطق زمنية متعددة ومقارنة السنة ونقص التغطية ومتجهات docs/design/time-compare.md. اعمل اختبارات وظيفية معزولة جديدة دون تكرار اختبارات الروتين وبلّغ عن أي خلل بالتفصيل.


## filter-edge — اختبارات عبور متجهات التبعية
الملفات المعتمدة فقط F dashboards/LinkedDashboard.test.tsx وlinkedFixtures.ts فقط

صمم اختبارات واجهة عبر DashboardContent أو الصفحة الفعلية مع اعتراض استجابات http محلياً للمدخلات L وT وE الأكثر أهمية من docs/design/linked-filters-acceptance.md، ضمن ملفاتك فقط. افترض depends_on وعقد filter-fetch.txt وبيّن الفشل الحالي لنعاود التشغيل بعد اكتمال الشريحة.
## عقد مستويات المحوري
المرجع target/pm/plan-pivot.md الفقرات ١ و٢. وضع اختياري داخل pivot لمنشئ MySQL/MariaDB مباشر واحد مع شروطه. VisualConfig.pivot_levels?: PivotLevels { children: String[], measures: PivotMeasure[] }. PivotMeasure { alias:String بصيغة JSON as، func:MeasureFn بصيغة JSON fn } يقبل count,distinct,sum,avg فقط. يصدّر D json_fields تفاصيل الأنواع. صِل ترتيب breakdowns بترتيب x ثم children واحد أو اثنان ثم col_col. يحتفظ y[0] بالمقياس الافتراضي الوحيد، ويضم measures كل مقاييس السؤال بترتيبها (١ إلى ٤). افرض click=off دون rows_sql. نتيجة أعمدة __level, __all, x, …children, col_col, …measures بالترتيب، __all=1 للإجمالي، 0 لسائر القنوات، اسم المقياس alias، مستوى صف التذييل 0. لا عمليات فردية لاسترداد الصفوف ولا تجميعات متداخلة في العميل. تصدير التقاطعات مجمعة. لا اعتماد لملخص تنبيه من صف عشوائي. العقد العام D builder::generate_pivot_sql(def:&BuilderDef,visual:&VisualConfig) -> Result<String, BuilderIssue>. يتولى دور لاحق ربط حفظه بملفات widgets بعد الشرائح الجارية. اكتبوا تواقيع الربط في target/pm/<id>.txt سريعاً.

## pivot-sql — توليد المجاميع في لقطة واحدة
الملفات المعتمدة فقط D builder/{mod.rs,generate.rs,generate/pivot.rs,generate/pivot/*.rs} وcrates/bi-store/tests/pivot_levels.rs

نفذ مولد SQL الحقيقي بعقد المستويات وplan-pivot ضمن الحارس دون تعديل الحارس. لا تجميع لاحق للمميز والمتوسط، اكتب اختبارات التوافق والحماية واكشف العقبات.


## pivot-screen — ربط النتائج بالشجرة وتبديل المقياس
الملفات المعتمدة فقط C {pivotSource*.ts,PivotSource*.tsx,PivotChart.tsx,PivotChart.test.tsx} وtarget/pm/pivot-screen.{ar,en}.json

نفذ العرض المتصل للمحوري وفق عقد المستويات عبر pivotLevels.ts وPivotLevelsGrid.tsx لزميل pivot-grid. الأحوال والمقياس والحدود والإجماليات والطي وإعادة الضبط. حافظ على المسطح والمستورد واختبر.


## pivot-editor — إعداد المستويات والقياسات في المحرر
الملفات المعتمدة فقط F editor/{RareColumns.tsx,Pivot*.tsx,pivot*.ts} وtarget/pm/pivot-editor.{ar,en}.json

نفذ تحكمًا بسيطاً لإعداد المستويات من تعريف المنشئ المطابق في محرر المحوري. اتبع عقد المستويات. اكتب عقد تمرير builder إلى RareColumns فوراً في target/pm/pivot-editor.txt. زميل لاحق يربط props وpreview إن لزم.


## pivot-check — صحة تجميع المصدر وتحقق المعاينة
الملفات المعتمدة فقط S routes/{pivot.rs,pivot/*.rs,preview.rs} وS query/pivot.rs

نفذ فحص توافق الأنواع ومخطط المنشئ على الخادم ثم استدع دالة توليد عقد المحوري ومراجعة نتائجها وحدودها. نفذ معاينة preview عند وجود pivot_visual مع builder. اكتب فورا تواقيع خدمة الحفظ وفحص الاستجابة لمن سيربطها. التسجيل الآلي في routes/mod.rs لـpub(crate) mod pivot; وquery/mod.rs لـpub(crate) mod pivot; بدور لاحق.
## عقد الفترة
قرار النطاق لبطاقة kpi مع kpi_mode=series في لوحة خاصة. يدعم حقلاً مدنيًا DATE معلنًا من منشئ مباشر MySQL/MariaDB بتقسيم يوم ومقياس واحد sum وبدون متوسط أو عد أو ترتيب أو حد أو تراكمي أو حقل SQL حر. تظل شروط النطاق غير الزمني بحالها، بلا قيود زمنية إضافية على الاستعلام، مع منع العرض البديل والقنوات الأخرى عند عجزها عن التحقق. X اسم عمود اليوم وy[0] اسم مجموع اليوم. تتبع هذه العقود بدلا من إنشاء جداول منفصلة للفترة. الأنواع Rust مصدرة من D json_fields وTypeScript في frontend/src/api/types.ts.
VisualConfig.period?: PeriodConfig { from:String, to:String, time_zone:String, coverage_start:String, coverage_end:String, comparison:PeriodComparison, custom_start?:String }. from وto اسما فلترَيْ فترة في اللوحة range_to، القيم بدايتان ونهايتان شاملتان مدنيتان بصيغة YYYY-MM-DD، يحسم الخادم النسبية ثم يحول نهاية الفترة والتغطية إلى حصرية. coverage_start وcoverage_end حدود اكتمال المصدر المعلنة يثبتها مؤلف المصدر المخوّل عند الحفظ. time_zone إما UTC أو Asia/Riyadh لأيام DATE المدنية دون افتراض توقيت جلسة SQL. enum PeriodComparison {Previous,Year,Custom} lowercase. الأفضل من visual.better. لا عرض عند الشك. ٨٠٠ يوم لكل طرف.
POST /widgets/{id}/run بنفس الجسم للمعتمد يرد QueryResult {columns,rows,truncated,period?} حقل period هو KpiPeriodOptions بصيغة camelCase كما في target/pm/time-math.txt اعتمادًا على لحظة التنفيذ الثابتة في الخادم، بيانات الأيام المجمعة المصرح بها وحدها باتحاد المقطعين وتسليم واحد، لا صفوف أصلية، يطابقها العميل ويحسب ملخص الأرقام. لا كاش لبطاقة الفترة. يجب أن تُرفض آلياً مسارات التشغيل غير المدعومة بدل الرجوع إلى تنفيذ الاستعلام الكامل. S routes/periods.rs يسجل pub(crate) mod calendar; ودور تسجيل لاحق يسجل pub(crate) mod periods; داخل routes/mod.rs. تواقيع التنفيذ في target/pm/<id>.txt فوراً.

## visual-wire — أنواع الحفظ وواجهات الرسم
الملفات المعتمدة فقط D json_fields.rs وD json_fields/analytics.rs وfrontend/src/api/types.ts وعند الاحتياج ملفات البنى الحرفية لـVisualConfig حصراً لاستكمالها

نفذ أنواع عقد روابط اللوحات وعقد المستويات وعقد الفترة والحقل DashboardFilter.depends_on المضاف Rust سابقا. أدخل PreviewSource.pivot_visual وQueryResult.period في TS. اعتمد serde deny_unknown_fields واختبارات ثبات البيانات وأعد تصدير الأنواع من json_fields. دون تغيير مفاتيح القائمة.


## visual-rules — قواعد قبول البطاقات والأنواع
الملفات المعتمدة فقط D widget_rules.rs وD widget_rules/analytics.rs وcrates/bi-store/tests/analytics_rules.rs

نفذ تحقق المدخلات الخالص للعقود الثلاثة في VisualConfig. احفظ القديم وافرض انتساب النوع الصحيح والمحاور والأسماء وعدم التكرار والتعارض وحدود النص. ارفض الروابط غير المطابقة أو المقياس غير المسموح. نسق مع pivot-sql وlink-save وtime-server في target/pm/visual-rules.txt.


## time-calendar — حدود الفترتين على الخادم
الملفات المعتمدة فقط S routes/periods/{calendar.rs,calendar/*.rs}

نفذ حساب فترة الاستعلام والخط الزمني المصرّح به فقط وفق عقد الفترة وtime-math.txt واختبارات عينات docs/design/time-compare.md. اكتب التوقيع للدور time-server فورًا، أعد خيارات KpiPeriodOptions بالصيغة المتفق عليها واتحاد المقاطع وفترة انتظار اليوم الأول.


## time-server — التجميع اليومي للفترتين من المصدر
الملفات المعتمدة فقط S routes/{periods.rs,periods/source.rs,periods/run.rs,periods/tests.rs,periods/sql.rs,periods/source/*.rs}

نفذ التحقق من المصدر والحفظ، والتوليد الموثوق للاستعلام على DATE بمعاملات الارتباط وفحص شروط التجميع، وتشغيل وإرجاع إجابة عقد الفترة عبر آليات query وguards وحدود الذاكرة. أبلغ فورا عن التوقيع في target/pm/time-server.txt. الربط لملفات widgets يتولاه زميل لاحق. استخدم calendar من زميلك.


## time-editor — اختيار الأساس والتغطية وتوقيت اللوحة
الملفات المعتمدة فقط F editor/{KpiColumns.tsx,Period*.tsx,period*.ts} وtarget/pm/time-editor.{ar,en}.json

نفذ واجهة التهيئة المبسطة في محرر بطاقة الرقم وفق عقد الفترة، بتفسير أثر التغطية والفترة والحالات. وثّق فوراً في target/pm/time-editor.txt حاجتك لتمرير filter أو builder أو حق من المكون الحاوي لدور الربط.


## time-view — توصيل المقارنة بالبطاقة المحفوظة
الملفات المعتمدة فقط C {KpiSeriesCard.tsx,KpiSeriesCard.test.tsx,KpiCard.tsx,ResultChart.tsx,PeriodResult*.tsx} وtarget/pm/time-view.{ar,en}.json

اربط النتيجة الفعلية لبطاقة السلسلة عند وجود period فقط بـcomputeKpiSeries في time-math ثم PeriodComparison في time-card وامنع عرض رقم آخر عند فقد الإثبات، تحقق من تعارض الإعدادات. لا تكسر غير المهيأ واختبر.
## عقد الفهرس الموحد للنماذج والمقاييس
المراجع target/pm/plan-{models,metrics}.md وdocs/design/{data-models,shared-metrics}.md. قرار المدير لنسخة ٢٫١٢ فهرس مخصص للمؤلف، بمصدر سؤال منشئ محفوظ مستقل MySQL/MariaDB من القاعدة نفسها. الحسابات المشتقة أسئلة محفوظة داخل الفهرس فقط، تبقى خارج ذاكرة SQL واللوحات والقنوات العامة. يسمح للمدير المدمج وحده باعتماد النموذج أو تغيير ربط الحقول أو إيقافه ونشر المقاييس بعد مراجعة أثر كل الاستخدامات. للمؤلف المأذون إنشاء سؤال مشتق وقراءة النموذج وإضافة موضع مقياس بإذن بناء المصدر والوجهة. لا إذن SQL مكتسب. لا تختلط مشاركة المساعد بالنشر.
تقع عقود التخزين في D repos/catalog.rs يعاد تصدير كل الأنواع منه، وعقود HTTP في S routes/catalog.rs. حقول Rust عامة بالإنجليزية بأسمائها المبينة دون تغييرات، تمثيل JSON مطابق، snake_case للتعدادات، الحقول ? هي Option مع default، يمنع أي حقل مجهول وكل الإدخالات محدودة.
Model {id:i64, question_id:i64, project_id:i64, revision:i64, active:bool, definition:ModelDefinition}. ModelDefinition {name:String, description:String, grain:String, row_stamp:String, fields:Vec<ModelField>}. ModelField {key:String, column:String, label:String, description:String, data_type:String, meaning:Meaning, unit?:String, stamp:String}. Meaning enum Identifier|Dimension|Date|Quantity|Money. الوحدة لمال riyal أو halala وللكمية اسم الوحدة. مفتاح الحقل يولد من الخادم ويثبت عند المراجعة. row_stamp يمثل هوية المصدر وبنية الصف وstamp منشأ المخرج. لا تعرض الأختام في واجهة المستخدم. ModelDraft {question_id:i64, project_id:i64, folder_id:i64, revision:i64 (0 للجديد), name:String, description:String, grain:String, fields:Vec<FieldDraft>}. FieldDraft {key?:String (غائب للجديد),column:String,label:String,description:String,meaning:Meaning,unit?:String}.
ModelQuestion {id:i64, model_id:i64, folder_id:i64, name:String, step:ModelStep}. ModelStep {operation:Operation (Count|Sum), field?:String, filter_field?:String, filter_value?:String}. تمثل الخطوات مراجع مفاتيح ثابتة فقط، تُبنى مرحلة منشئ فوق الأصل الموثوق. منع استخدام الحقول غير المعتمدة وسحب الموافقة عند تغير المعنى أو الوحدة أو الصف إلا بعد مراجعة صريحة.
Metric {id:i64, model_id:i64, revision:i64, name:String, formula:MetricFormula}. MetricFormula {unit:String, gross:String, returns:String, discounts?:String} جميع الحقول مفاتيح ثابتة. MetricUse {widget_id:i64,metric_id:i64,bindings:MetricBindings}. MetricBindings {branch_field?:String, branch_value?:String, date_field?:String, from?:String, to?:String}. شرط الفرع ثابت للمقارنة أو غائب، from وto اسما فلترَي فترة اللوحة أو لا قيد تاريخي.
تخزين عبر ترحيل 030_question_catalog.sql. كل ما يحتاج JSON يخضع للأنواع أعلاه. المفاتيح الخارجية تحمي دورة الحياة مع questions_all وwidgets. عند حذف الأصل لا تنفيذ ولا رجوع إلى استعلام قديم. وقف اعتماد أو سحب صلاحية يفشل مغلقًا. تجنب فقدان المراجع أو تعطيل الحذف. كل تغيّر مؤثر في الجداول الجديدة أو مصدر معتمد يبطل ذاكرة القراءة والمراجعات المناسبة. استخدم واجهات المتجر من target/pm/catalog-store.txt وcatalog-metrics.txt عند ورودها. لا تتخطّ آلية الحراسة للمصادر المحمية. احصر النتائج بالمأذون والمسودات بالجلسة.
تسجيل وحدات S routes/catalog.rs يملكه منسق مسارات لاحق يعلن pub(crate) mod لكل من source وmodels وderived وmetrics وplacement وreview ويستخدم router(state) أو دمج الراوتر قبل with_state. توضع أنواع HTTP في S routes/catalog/types.rs. انشروا تواقيع العقود في target/pm/<id>.txt فور البدء.

## catalog-store — حفظ النماذج والأسئلة المشتقة
الملفات المعتمدة فقط crates/bi-store/migrations/030_question_catalog.sql وD repos/{mod.rs,catalog.rs,catalog/types.rs,catalog/models.rs,catalog/derived.rs} وcrates/bi-store/tests/catalog.rs

نفذ الترحيل المشترك والعقود كلها عدا ModelDraft وFieldDraft (HTTP) وواجهات قراءة وحفظ النماذج والمشتقات بالمعاملات. سجل mod metrics; pub use metrics::*; للزميل. لا تحذف ربط المقياس عند فقد المصدر بما يعيد تفعيل البطاقة. أعلن فوراً في target/pm/catalog-store.txt مخطط الجداول وتواقيع الدوال بما فيها تحكم الإصدارات والإبطال عند التغيير، وأثر الترحيل على أدوات الإصدار.


## catalog-metrics — الإصدارات وربط المقياس بالبطاقات
الملفات المعتمدة فقط D repos/catalog/{metrics.rs,metrics/*.rs} وcrates/bi-store/tests/catalog_metrics.rs

نفذ قراءة وكتابة المقاييس بإصدار ذري وإبطال الاعتماد وتحميل مواضع المتأثرين بما فيها المحذوفة مؤقتاً، وإنشاء موضع جديد من WidgetInput عبر widgets::create_in وكتابة مرجعه في نفس المعاملة. اتبع ترحيل زميل catalog-store، وقدم تواقيعك فورا في target/pm/catalog-metrics.txt.


## model-resolve — مطابقة الحقول وبصمة صف المصدر
الملفات المعتمدة فقط S routes/catalog/{source.rs,source/*.rs}

نفذ حل المصدر الحالي والتحقق من الاستقلال وبصمات الصف والمخرجات وإرجاع الحقول المتاحة فعلاً كما في عقد الفهرس. استخدم model_source_for وcolumns مع فحص مخطط حي للمنشئ ونسخة أخرى موثوقة للمقياس المنشور دون اشتراط حق مستقل على القاعدة للقارئ. افصل إعادة التحقق الآمن عن النشر وربط الأعمدة. غطّ حذف parcels وبقاء عدّ جدة وتوقف الجميع إن تغيّر الصف. اكتب فورًا عقد الاستعمال قبل التعديل في target/pm/model-resolve.txt.
## واجهة خدمات الفهرس
مسارات موقعة /api/v1/catalog مع حق التأليف الفعلي والجلسة والحماية من CSRF، جميع json المحددة رشيدة الحجم وdeny_unknown_fields. اعتمد عقد الفهرس أعلاه، وحدّ ٢٠٠ حقل و٦٤KiB لكل تعريف و٥٠٠ تعريف أو استخدام. أسماء handlers موضوعة بين قوسين. يعتمد واجهة المراجعة قرارا ذرياً مع بصمة المصدر والحقول والمراجعة والاتصال وجميع الاستخدامات وأذونات الجلسة. يمثل review_id نصًا معتماً، صالح لعشر دقائق للمستخدم والجلسة، استخدام واحد. عقدا Apply<T> {review_id:String, draft:T} وReview {review_id:String} عامّان.
- GET /models?project_id=P&folder_id=F (models::list) -> Model[] للمأذونين. اختبارات المستخدم الحالي قبل ووقت التسليم. لا مسودات ولا إفشاء، تظهر النماذج النشطة فقط إلا للمدير الذي يرى الموقوفة. اختيار الحقول المتاحة عبر GET /questions?model_source_id=I&project_id=P&folder_id=F -> {columns:[{name,type}]} من model-eligibility.
- POST /models/preview (models::preview) يقبل ModelDraft ويرد ModelReview {review_id:String,affected:Vec<String> بأسماء المشتقات والمقاييس بعد التحقق الكامل,sample:QueryResult} لعينة مصرح بها محدودة إلى ١٠ صفوف. POST /models/apply (models::apply) يقبل Apply<ModelDraft> ويرد Model بعد اعتماد صريح. POST /models/stop (models::stop) يقبل Stop {id:i64, revision:i64} ويوقف الاعتماد والمستهلكين فورًا ويرد 204.
- GET /questions?model_id=M&folder_id=F (derived::list) -> ModelQuestion[]. POST /questions (derived::save) يقبل NewDerived {model_id:i64,revision:i64,folder_id:i64,name:String,step:ModelStep} ويرد ModelQuestion. POST /questions/{id}/run (derived::run) بلا جسم يرد QueryResult للخطوات الموثوقة فقط، مع 409 عند تعذر إعادة الاعتماد و404 عند المنع. لا يأخذ SQL ولا يعرضه ولا يقبل توليد لوحة.
- GET /metrics?model_id=M&folder_id=F (metrics::list) -> Metric[] للمؤلف المأذون. POST /metrics/preview (metrics::preview) يقبل MetricDraft {id?:i64,revision:i64,model_id:i64,name:String,formula:MetricFormula} ويرد MetricReview {review_id:String,uses:Vec<Impact>} حيث Impact {widget_id:i64,dashboard:String,scope:String,before?:String,after?:String,delta?:String} للمبالغ النصية، فلا تعتبر القيمة المعدومة صفرًا. استخرج الاستخدامات من المخزن وافحص جميع الأذونات والإصدارات واعرض أثر النشر الفعلي على كل بطاقة بمجموعها ونطاقها، وعند الإصدار الأول بلا بطاقة يسمح بقائمة فارغة مع التحقق من سلامة التنفيذ. POST /metrics/apply (metrics::apply) يقبل Apply<MetricDraft> ويرد Metric.
- POST /discard (review::discard) يقبل Review ويرد 204. POST /place (placement::place) يقبل NewPlacement {metric_id:i64,revision:i64,dashboard_id:i64,tab_id?:i64,title:String,bindings:MetricBindings} ويرد Placed {widget_id:i64}. يوقّع وصول المؤلف للوحة والمصدر، ينشئ موضعًا خاصًا kpi غير قابل للتحويل إلى سؤال مع SQL علامة فارغة غير قابلة للتنفيذ، وعرض نشط من المرجع فقط في اللوحة الخاصة. تثبت مراجع الفلاتر ويمنع التجاوز في التشغيل والتصدير وكل القنوات.
كل أنواع المدخلات والمخرجات السابقة الإضافية باستثناء QueryResult وModelReview تنشأ مركزياً في S routes/catalog/types.rs بمرئية pub(crate) يعاد التصدير عبر super::* في S routes/catalog.rs. يُرجع صاحب models الاستجابة ذات العينة وكذلك derived::run عبر بناء جسم JSON محدود مأمون وفق query الفعلي.
اعتماد المسارات للقراءة والنشر فقط دون إضافات استباقية. اكتب واجهتك في target/pm/<id>.txt عند الحاجة ولا تنتظر إلى النهاية.

## catalog-router — توحيد العقود وتسجيل المسارات
الملفات المعتمدة فقط S routes/{mod.rs,catalog.rs,catalog/types.rs} وS query/mod.rs وfrontend/src/api/{catalog.ts,catalogTypes.ts,catalog.test.ts}

نفذ تسجيل المسارات والعقود Rust دون تنفيذ المعالجات التي يملكها آخرون، وأنواع ودوال العميل المطابقة لجميع العقود طبق أسمائها واعتمد مسارات API الحالية. سجّل أيضا pub(crate) mod periods وpub(crate) mod pivot وpub(crate) mod board_links وroute POST /widgets/{id}/board-link->board_links::open وpub(crate) mod filter_values في routes/mod.rs وpub(crate) mod pivot في query/mod.rs. أضف pub(crate) mod calculation داخل catalog. اكتب تواقيع TS فورا في target/pm/catalog-router.txt.


## catalog-review — مراجعة ذرية وتأكيد تبعيات النشر
الملفات المعتمدة فقط S routes/catalog/{review.rs,review/*.rs} وD repos/edit_reviews.rs لإضافة واجهة آمنة عند الحاجة

نفذ خدمة مراجعة مشتركة للنماذج والمقاييس وفق عقد HTTP، باستعمال edit_reviews وشرط المدير المدمج والجلسة والحدود والتحقق من بصمات الطلب والمراجعة الدلالية. اكتب تواقيع Rust للزملاء فورًا في target/pm/catalog-review.txt بما فيها discard.


## model-publish — مسودة النموذج وعينة صفوفه واعتماده
الملفات المعتمدة فقط S routes/catalog/{models.rs,models/*.rs}

نفذ جميع handlers models وربطها بالمصدر والمراجعة والتخزين وفق عقد الفهرس. اتبع تواقيع بقية الفريق في target/pm/ عند ورودها. امنع الخطأ في المعنى والوحدة أو كشف بيانات. اختبر الفروع.


## model-run — تشغيل الأسئلة المبنية على نموذج
الملفات المعتمدة فقط S routes/catalog/{derived.rs,derived/*.rs}

نفذ جميع handlers derived بالمنشئ فعليًا عبر مخرجات model-resolve وcatalog-store وفق العقد. اربط الهوية والصلاحيات عند كل قراءة، امنع تجاوزها، اختبر الاستقلال والانقطاع وإعادة الاعتماد.


## metric-run — توليد استعلام المقياس واعتماد حقوله
الملفات المعتمدة فقط S routes/catalog/{calculation.rs,calculation/*.rs} وS routes/questions/metric/{expression.rs,tests.rs} عند حاجة توسيع التوليد فقط

نفذ حل مرجع المقياس وإنتاج SQL موثوق من المصدر مع متغيرات الفترة وقيد الفرع باستخدام metric-formula وmodel-resolve، وحساب المعتمد والمقترح من اللقطة نفسها لمراجعة الأثر (مع دلتا دقيقة) عبر query وأذونه وحدوده. وفر دوال للربط والتشغيل والمعاينة وعلنها سريعاً في target/pm/metric-run.txt. لا تكتب في widgets.


## metric-publish — حساب أثر التعديل على كل لوحة
الملفات المعتمدة فقط S routes/catalog/{metrics.rs,metrics/*.rs}

نفذ handlers metrics وفق واجهة الفهرس. استخدم خدمة catalog-review وmetric-run للحساب وcatalog-metrics للحفظ واقرأ target/pm/*.txt عند ورودها. لا نتائج جزئية، لا اعتماد لمعاينة تغيرت، اختبر التزامن.


## metric-place — التأليف ووضع مقياس مشترك في لوحة
الملفات المعتمدة فقط S routes/catalog/{placement.rs,placement/*.rs}

نفذ handler placement::place بأمان بكل الأقفال على KPI خاص في لوحة مؤهلة وفق عقد خدمات الفهرس. وفر دالة جلب وفحص تشغيل بطاقة بعد الأذونات تحفظ المرجع ولا تسمح بقناة بديلة أو نص تنفيذي عند تغيّر المصدر. راجع metric-run وcatalog-metrics. وثق العقد فورا لمالك الدمج في target/pm/metric-place.txt.
## واجهة الفهرس داخل مجهر
يملك catalog-home صفحة /catalog?project=P&folder=F ومعامل اختياري question=Q للاعتماد من السؤال أو model=M لاختيار نموذج أو view=metrics للوصول للمقاييس. لا عناوين أو SQL في الرابط. واجهة RTL/LTR مركزها مهمة واحدة وخط مقروء، انتقال بالعناوين وإجراءات واضحة وإخفاء التفاصيل غير اللازمة. راجعوا أدلة target/pm/design-models.md وdesign-metrics.md وdocs/design والأمثلة. التنفيذ من API حقيقي ولا عيّنات خارج الاختبارات. مصادر الأنواع والدوال frontend/src/api/catalogTypes.ts وcatalog.ts من دور catalog-router، راجعوا target/pm/catalog-router.txt. مكوّنات named export بأسماء ملفاتها تحت F catalog.
- ModelEditor({ projectId:number,folderId:number,questionId:number,model:Model|null,onDone:(model:Model|null)=>void,onCancel:()=>void }) للمسؤول عن المسودة والتعديل والسحب.
- DerivedQuestions({model:Model,folderId:number}) للإنشاء والاختيار والقراءة.
- Metrics({model:Model,folderId:number,admin:boolean}) لإدارة القائمة واختيار المقياس والتحرير.
- PlaceMetric({metric:Metric, model:Model,folderId:number,onDone:(dashboardId:number)=>void,onCancel:()=>void}) لإضافة المقياس إلى لوحة.
- يربط catalog-home المكونات الثلاثة الأولى في شاشة واحدة مع إظهار المُختار فقط، وmetrics-ui الرابع عند اختيار الإضافة. افحص إبطال الصلاحية وطلبات الجيل السابق وعدم إبقاء البيانات بعد السحب. اكتبوا تعليمات الاختبار فورًا في target/pm/<id>.txt.

## catalog-home — صفحة الفهرس ومدخل المنشئ
الملفات المعتمدة فقط frontend/src/App.tsx وF {catalog/Catalog*.tsx,catalog/lazyRoute.tsx,catalog/catalog*.ts,questions/QuestionHeader.tsx,builder/TablePanel.tsx} وtarget/pm/catalog-home.{ar,en}.json

نفذ واجهة الفهرس وطرق الوصول وفق العقد، بدءًا من سؤال منشئ محفوظ ومن جدول المنشئ كتجربة تأليف مرتبطة بالسياق. احمِ الدخول والرؤية والمراجعة والحالات. وثق طرق الدخول للاختبارات وقبول التصميم.


## models-ui — تجربة نشر النموذج ومراجعة البدائل
الملفات المعتمدة فقط F catalog/{Model*.tsx,model*.ts} وtarget/pm/models-ui.{ar,en}.json

نفذ تجربة ModelEditor البسيطة للنشر والتعديل ومعاني الحقول ووحداتها وعينة الصفوف وإعادة ربط البديل والتغيّر قبل الاعتماد والسحب وفق عقد الفهرس. اختبر وخاطب مراجع التصميم عبر ملفك.


## derived-ui — بناء سؤال من حقل معتمد
الملفات المعتمدة فقط F catalog/{Derived*.tsx,derived*.ts} وtarget/pm/derived-ui.{ar,en}.json

نفذ DerivedQuestions لتأليف الأسئلة المشتقة وعرض النتائج والتعامل مع انقطاع ربط حقل وعودة الاعتماد. حقق شروط docs/design/data-models.md مع الاختبارات.


## metrics-ui — تعريف المقياس ومراجعة أثر النشر
الملفات المعتمدة فقط F catalog/{Metric*.tsx,metric*.ts} وtarget/pm/metrics-ui.{ar,en}.json

نفذ Metrics لإظهار المقاييس وإنشاء مقياس وحقول النقد والتحقق من الوحدة ومعاينة أثر التعديل وضبط القيم السابقة واللاحقة وإلغاء المراجعة واعتمادها، واستدعاء PlaceMetric. اختبر.


## placement-ui — اختيار لوحة وفرع وفترة لمقياس
الملفات المعتمدة فقط F catalog/{Place*.tsx,place*.ts} وtarget/pm/placement-ui.{ar,en}.json

نفذ نموذج إضافة موضع على لوحة يملك المؤلف صلاحيتها بتبويبها وفترة وشرط فرع عند الطلب والعودة للوحة وتحديثها. اختبر عدم كشف المحجوب ووضوح الأثر.


## editor-bridge — ربط إعدادات الرسوم بالحفظ والمعاينة
الملفات المعتمدة فقط F editor/{SettingsColumn.tsx,ColumnsGroup.tsx,typeColumns.ts,typeConfig.ts,typeConfig.test.ts,widgetInput.ts,widgetInput.test.ts,useBuilderPreview.ts,useCardRuns.ts,previewInput.ts,previewInput.test.ts,useCardDraft.ts,useSaveCard.ts} وtarget/pm/editor-bridge.{ar,en}.json

نفذ ربط الخصائص للأدوار pivot-editor وtime-editor وlink-draft طبق تواقيع target/pm الخاصة بها. الحفاظ على الحقول في التحرير والحفظ، منع النقل لسؤال أو نوع غير مناسب، preview.pivot_visual مع المنشئ، منع نتيجة عادية مضللة للفترة. اختبر واذكر ما تحتاج للتوسعة فوراً.


## link-return — التراجع وحجب الوجهة عند فقدان الإذن
الملفات المعتمدة فقط F dashboards/{DashboardScreen.tsx,DashboardPage.tsx,DashboardPage.test.tsx,MarkTable.tsx,boardReturn*.ts,BoardReturn*.tsx,useDashboard.ts} وtarget/pm/link-return.{ar,en}.json

نسق مع target/pm/link-menu.txt والنص في DrillProvider. نفذ العودة الآمنة للشاشة والتمرير وتبويب المصدر والأثر المفيد مع حجب الوجهة أو بيانات سابقة عند المنع أو التراجع، ودعم الجدول إن أجازه محرر العلامات. اتبع plan-links.md في نطاقك واختبر.
## قواعد ربط الطبقات
هذه توسعات موضعية في ملفات مشتركة، غيّر فقط نقاط الربط المطلوبة ولا تعد تنسيق أي ملف مشترك ولا تتراجع عن عمل زميل. اعتمد أحدث target/pm/{filter-*,link-*,metric-place,pivot-check,time-server}.txt. لا تشغيل بديل أو عودة إلى النص المحفوظ عند الفشل، ولا تمرير إعدادات عرض إلى قناة لا تفهمها. الأولوية لحماية المستخدم والمصدر.
قرار حسم الدليل المقطوع في الربط لهذا الإصدار هو رفض الاعتماد على المقطوع حتى للقيم الظاهرة مع تفسير للمؤلف دون إسقاط أو توسيع. 409 conflict عند فقد الدليل يفرض محاولة تحقق واحدة مجمّعة قبل إعادة المحجوب وحده، لا حلقة. الجدول المحوري المصدر فيه تقاطعات مجمعة دون صفوف فردية. يقتصر استخدام الفترة والمقياس على العرض الخاص فلا يظهر تنزيل غير صالح أو إعداد تثبيت عام أو تنبيهات أو تقارير لقناة لم تدعم المرجع.
التحقق عند التثبيت يدعمه دور channels-lock بمساعد pub(crate) async fn require_shareable(pool:&SqlitePool,dashboard_id:i64)-> Result<(),AppError> في S query/unattended.rs، ويتأكد من pin الأقفال في عمليات الإضافة. ربط التنفيذ دور run-bridge. ربط الحفظ دور save-bridge. وثّق بسرعة في target/pm/<id>.txt أي توافقات لازمة مع الزملاء. ابدأ بالاختبارات والمساعد المفصول قبل تعديل المواضع المشتركة.

## run-bridge — مسار التشغيل الموقّع ومنع التنفيذ البديل
الملفات المعتمدة فقط S routes/{widgets.rs,widgets/analytics*.rs,public/run.rs,drill.rs,export/mod.rs,export/cards.rs,questions/run.rs} في أجزاء تنفيذ الفترة والمحوري والمقياس فقط

اربط مداخل تشغيل وقراءة وتسليم البطاقة بعقود target/pm/{metric-place,pivot-check,time-server}.txt. راجع target.check_filters المضاف. منع القنوات غير المدعومة قبل التنفيذ والكاش بما فيه التصدير والتقرير والتنبيه، فحص تقاطعات المحوري قبل تسليم JSON أو تخزينه بما في ذلك المحفوظ. حافظ على تغييرات filter-data. اختبر منع كل مسار بديل.


## save-bridge — ربط حفظ المحوري والفترة ومراجع المقياس
الملفات المعتمدة فقط S routes/admin/{widgets.rs,widgets/{build,place,save,analytics}.rs,widgets/analytics/*.rs,questions.rs,draft_import/validation.rs} لأجزاء الحفظ الجديدة فقط

نفذ تحقق وتوليد وحفظ المحوري وperiod ومنع تحويل أو تعديل المقياس كـSQL واستثناءات الحفظ، وفق target/pm/{pivot-check,time-server,metric-place}.txt وplan-pivot.md. ارفض board_link وperiod في الأسئلة والنسخ إليها مع depends_on. امنع تغيير إعداد مؤثر بلا حق. احتفظ بربط link-save وfilter-save، دوّن في target/pm/save-bridge.txt ما تحتاجه لمحرر SQL الافتراضي عند تأليف المنشئ.


## channels-lock — إغلاق التثبيتات غير المدعومة
الملفات المعتمدة فقط S query/unattended.rs وS routes/admin/{alerts/body.rs,schedules/body.rs,schedules/draft.rs,public_links.rs,dashboards.rs} وS routes/public/{page.rs,delivery.rs} وS query/unattended/analytics*.rs في أجزاء الفترة والمقياس والمحوري فقط

نفذ فحص عدم إمكان تثبيت لوحة بالمقياس أو الفترة على القنوات البديلة وإغلاق تعديل الفلاتر إن كسر موضعاً، ومراجعة إيقاف المحوري عند عدم دعم التجميع الصريح في التنبيهات والتقارير. نفذ require_shareable مع الاحتفاظ بتغييرات filter-pins وfilter-save وlink-channels. لا تضف حدًا على لوحة مستقلة بالخطأ. اختبر.


## rows-gate — مراجعة صلاحية فلاتر الصفوف المباشرة
الملفات المعتمدة فقط F dashboards/rows/{RowsScreen.tsx,RowsScreen.test.tsx,LinkedRows*.tsx,useLinkedRows*.ts} وtarget/pm/rows-gate.{ar,en}.json

عند فتح رابط صفوف مرتبط مباشرة راجع معاينة العضوية قبل أي بيانات، شارك آلية filter-view.ts إن أمكن، خلاف ذلك احجب صفوف الزوج غير الموثق مع عودة واضحة لا تتجاوز الفلتر. تحقق من السحب ومنع بيانات قديمة.


## session-proof — اختبار تكامل السحب والنطاقات
الملفات المعتمدة فقط target/pm/channels-audit.md فقط

مراجع مستقل للقراءة في شيفرة المنتج ومراجعة خطة الربط. تتبع أخطار انكشاف أو استدعاء SQL أو اعتماد كاش عند السحب في كل مسار لهذه الميزات، مع التركيز على التدفقات غير المغطاة في عقود الفريق. لا بيانات أو شبكة أو تشغيل. اكتب تقريرًا موجزًا عن الثغرات المنطقية المؤكدة على مستوى الأذونات التطبيقية في حدود الوظيفة فقط واختبارات منع التراجع، تجنب تكرار العمل الجاري.
## استكمال فحص التثبيت
filter-pins يملك D repos/public_links.rs واختباراته في crates/bi-store/tests/public_links.rs وS routes/public/delivery.rs في موضع التبعية وحدها للتأكد من صحة اللوحة في معاملة تثبيت جميع القنوات بما فيه الاستيراد، والحجب بعد تغيّر الحالة في التسليم. بالتنسيق مع channels-lock يشمل فحص الحفظ الذري منع تثبيت لوحة ذات period أو مرجع metric_uses حتى أثناء الانتظار.
i18n-join مخوّل بتصحيح الفواصل وأخطاء JSON في target/pm/*.{ar,en}.json دون تغيير أي نصوص أو مفاتيح المساهمين.
## release-meta — تجهيز حزمة الإصدار ٢٫١٢٫٠
الملفات المعتمدة فقط Cargo.toml (رقم workspace.package.version فقط بتفويض المالك بإصدار ٢٫١٢) وCargo.lock للأسماء المحلية الأربعة حصراً وdocs/releases/{features.json,v2.12.0.md}

جهز ترقية 2.11.0 إلى 2.12.0 دون تبعية جديدة، ست مزايا فقط، وسجل نشر عربي وإنجليزي مع حدود وتراجع ونسخ احتياطي واضح قبل 030. لا تدّع النجاح أو النشر، اعتمد ميزات المنتج الفعلية بالملفات والعقود. أخبرني بأي خطوة غير مدعومة لوضعها ضمن المراجعة النهائية. لا تبن ولا تدفع.


## migration-check — حفظ بيانات ٢٫١١ عند الترقية
الملفات المعتمدة فقط crates/bi-store/tests/{migrations.rs,catalog_migration.rs} فقط

راجع مخطط 030 الفعلي وأضف اختباراً تكاملياً لترقية نسخة مصطنعة من 029 بتحقق صلاحيات الحقول والأقفال والتثبيت والعناوين والمرجع الموقوف وPRAGMA foreign_key_check. حافظ على كل اختبارات الترحيلات السابقة. وثق قصوراً مؤكداً بلا تعديل الترحيل لينفذه مالكه.


## pivot-db — مطابقة تجميع المصدر بعشرة طلبات
الملفات المعتمدة فقط crates/bi-server/tests/pivot_analytics.rs وtarget/pm/pivot-db.txt

اكتب اختبار تكامل حقيقي live-db على MySQL وMariaDB باستعمال بيئة اختبارات المشروع المعزولة المتاحة للمدير لتوليد وتجربة SQL من generate_pivot_sql عبر الحارس الحقيقي، ودقة المتوسط وعدّ الأفراد المميزين على عينة docs/design/pivot-levels.md مع التقييد. لا تشغيل Docker أو Cargo. تأكد من أمر تشغيله ودوّنه في target/pm/pivot-db.txt. لا إرسال بيانات خارجية.


## handbook — دليل البدء بالميزات الست
الملفات المعتمدة فقط docs/analytics.ar.md وdocs/analytics.md وREADME.ar.md وREADME.md

أنشئ دليلاً موجزاً عملياً عربيًا وإنجليزيًا اعتماداً على المنتج المنفذ والعقود، بخطوات واضحة وعينات مولدة وحدود وأذونات وسحبها، مع إبقاء صفحة القراءة الأولى قصيرة وربطها بالدليل وتحديث نسخة البدء. لا تخمين لقياسات الإصدار أو حالة النشر ولا تحرير جدول القياسات المؤتمت. أشر لي عند وجود نصوص أو خطوات تحتاج مراجعة نهائية.


## roadmap — تحديث خريطة مجهر ومقارنة ميتابيس
الملفات المعتمدة فقط docs/{progress.md,metabase-progress.html,roadmap.html} والملف المؤقت target/pm/roadmap.txt

حدّث حالة ٢٫١١ المنشورة وخريطة ٢٫١٢ على أساس العقود الفعلية كمحتوى حزمة الإصدار المقرر. اذكر نطاقات التنفيذ وحدود ما تبقى مقابل Metabase ولا تخلط ميزات جدول الإصدار بحزم المقارنة ولا تدّع مطابقة حية أو نشرًا. تجنب أي إعادة تصميم أو CSS وحافظ على بساطة المحتوى. اكتب منطق العد والمراجع في target/pm/roadmap.txt لمراجعة المدير.
## توافق مفاتيح الترجمة
يتولى i18n-join وحده الآن إعادة تسمية timeEditor.zero إلى timeEditor.zeroBase في target/pm/time-editor.{ar,en}.json وF editor/PeriodSettings.tsx وأية إشارة حرفية إليه في F editor/PeriodEditor.test.tsx. تحتفظ بقية النصوص بملّاكها. لا تعطيل لفحص الجمع.
## schema-list — تحديث عقد فحص الجداول
الملفات المعتمدة فقط crates/bi-store/tests/db.rs فقط

شغّلت cargo test -p bi-store. راجع target/pm/store1.log والخطأ creates_schema_in_empty_file بعد 030. وسّع القائمة الحرفية المتوقعة بالجداول الجديدة الصحيحة وفق الترحيل دون التأثير على أي شرط آخر أو قبول عناصر متغيرة.


## catalog-send — مراجعة تزامن استدعاء مصدر الفهرس
الملفات المعتمدة فقط target/pm/send-diagnosis.txt فقط

اقرأ target/pm/rsend.log وtarget/pm/r5.log وS routes/catalog/source.rs ورصد مصدر رسائل Send عامة عند عمليات الفهرس وquestions::list. حدّد العلاج الأدنى في source.rs لزميل model-resolve مع مثال مقتضب ولا تعدّل المنتج أو تشغل Cargo.


## design-roadmap — فحص وضوح خارطة الطريق وصفحة المقارنة
الملفات المعتمدة فقط target/qa-roadmap/visual.py وdocs/reports/analytics-roadmap-design.md

مراجعة مستقلة لصفحتي docs/roadmap.html وdocs/metabase-progress.html الجاري تحديثهما لهذا الإصدار. حضّر target/qa-roadmap/visual.py بالاستفادة من target/qa/usage.md لتشغيل معزول headless بواسطة المدير دون شبكة وبيانات مولدة من الملفين فقط بلا file://. لا تشغّل بنفسك. التقط عند التشغيل أدلة آلية لعرضهما واستجابتهما وقياساتهما والحالات المنطبقة على المستند الساكن وخاصة التكبير والأزرار والتركيز. التقرير بعد وصول الأدلة لاحقاً فقط.
## metric-read — تسليم موضع المقياس دون بيانات التأليف
الملفات المعتمدة فقط S routes/{dashboards.rs,admin/widgets/body.rs,admin/widgets/metric_view.rs} وfrontend/src/api/types.ts لحقل Widget فقط وS routes/catalog/placement/page_tests.rs مع تسجيل داخلي فقط في placement.rs

نفذ عبر GET لوحة عضو مسجل إضافة shared_metric?:true فقط للبطاقة المرتبطة فعلاً. افحص الربط بدون استعلامات منفصلة لكل بطاقة أو كاش قديم. احجب SQL وrows وbuilder وأذونات المصدر ومراجع المقياس ومعرّف القاعدة عن المشاهد. لا كشف للبيانات الوصفية في العام. حافظ على إشارات الأقفال وboard_link. اختبر.


## card-safety — السلوك الآمن للبطاقة والتنزيلات
الملفات المعتمدة فقط F dashboards/{CardBody.tsx,WidgetBody.tsx,WidgetCard.tsx,WidgetHeader.tsx,CardMenu.tsx,TabBoard.tsx,useWidgetRun.ts,useWidgetRun.test.ts,CardStates.test.tsx,AnalyticCard*.tsx,DashboardHeader.tsx,DownloadMenu.tsx,useCardExport.ts} وF editor/{PreviewCard.tsx,PreviewCard.test.tsx,WidgetRow.tsx} وtarget/pm/card-safety.{ar,en}.json

نفذ توصيات target/pm/time-view.txt مع الوضع المماثل للبطاقة ذات widget.shared_metric?:true. لا إعادة نتائج الدورتين عندما تتغير مراجعات الأذونات أو البيانات ولا ظهور البديل أو المخبأ عند الفشل. أوقف الإجراء غير المدعوم عند المقياس والفترة بما فيه التنزيل الفردي والكامل والتنبيه وتحرير مرجع المقياس كنص. احتفظ بخيارات التقاطعات للمحوري حيث يدعمها الخادم. طبّق إعادة التركيز بعد إعادة المحاولة وبوابة حالات البطاقة. وضح مواضع إضافية إن لزم.


## release-qa — مراجعة الترقية وسلامة عيّنة مجهر
الملفات المعتمدة فقط target/pm/upgrade.py وtarget/pm/upgrade.md فقط

اكتب فحص مدير مؤقت عبر sqlite3 وPython قياسي يستخدم بيانات مصطنعة فقط في target/pm/upgrade ويطبق 001..029 ثم 030 من المخزن الفعلي وفق تراكيب المشروع. تحقق من بقاء نموذج مصطنع من لوحة وبطاقة وأذونات وحالة الحقول والأقفال وتسلسل الإصدارات وحذف/سحب الأصل مع الاحتفاظ بالربط. دون خدمات أو شبكة أو أي ملف خارجي. اختبره واذكر نتائج ملموسة وحدود طريقة الفحص.
## إتمام حماية الروابط
link-save يملك حجب board_link في S routes/questions.rs على السؤال المستقل، و D repos/widgets/write.rs و D repos/widgets/link_checks.rs مع crates/bi-store/tests/board_link_writes.rs لتأكيد النسخة في معاملة الكتابة عند تعديل المصدر أو الوجهة المتزامن. غطّ أي تغيير بمراجعة حالية بلا إعفاء على لوحة غير محمية. تجنب تغيير السلوك فيما عدا الربط وصن إعدادات المحوري والفترة واختبارات الحفظ.
## metric-live — تشغيل المقياس في لوحتين على المصدر التجريبي
الملفات المعتمدة فقط S routes/catalog/metrics/live.rs وS routes/catalog/metrics/live/*.rs وتسجيل mod live; بشرط all(test, feature = "live-db") في S routes/catalog/metrics.rs فقط

اكتب اختبار live-db متكامل للمدير لسيناريو docs/design/shared-metrics.md ببيانات MySQL/MariaDB مولدة ومعزولة. ابدأ اعتماداً من النماذج ونشر المقياس وموضعين وتشغيل النطاقين ومراجعة النسخة وانتقال الأرقام بعد الخصم والسحب، سواء بالراوتر أو المساعدات المعتمدة في المشروع، مع تفقد صلاحية القارئ. استخدم fixture مستقلة عن بقية المسارات وعقود test-db فقط. وثق التشغيل في target/pm/metric-live.txt.


## link-live — من علامة فعلية إلى لوحة بإذن مستقل
الملفات المعتمدة فقط S routes/board_links/live.rs مع تسجيل mod live; بشرط all(test, feature = "live-db") في S routes/board_links.rs فقط

اختبار فعلي عبر الموجه على mysql وmariadb عبر مرافق live-db وبيانات مولدة مستقلة للاختبار من docs/design/board-links.md. أثبت حفظ الرابط والتحويل ورفض الوجهة بعد سحب الصلاحيات وغيابها في الرد. لا تكرر اختبارات API الموجودة، افحص التكامل الأصعب. وثّق في target/pm/link-live.txt.


## upgrade-import — مراجعة سلوك ترقية المستورد بلا تطبيق
الملفات المعتمدة فقط target/pm/import-review.md فقط

مراجعة للقراءة للمستورد metabase-import لو تأثر جراء 030. وضح بالملف والسطر سلوك --apply والغرض من القراءة الجافة والمخاطر الدقيقة ليلتزم التوثيق بالواقع. راجع عدم تمرير خيارات مترابطة لقنوات البريد وحاجة اختبار أو إصلاح. لا بيانات فعلية أو تعديل أو تنفيذ.


## parity-review — مراجعة حصيلة ميتابيس والأرقام
الملفات المعتمدة فقط target/pm/parity-review.md فقط

راجع كتحليل أعمال مستقل خريطة الطريق المحلية وعقود الميزات الست وشروط مقارنة Metabase الحالية، مع سجل ٢٫١١ المنشور. أعطني طريقة عد واضحة لمجالات المقارنة ومزايا سجل الإصدار مع حدودها. اذكر الاختلافات بأسماء المحاور والتقدم الفعلي فقط في ملفك، بلا تعديل مواد الآخرين أو افتراض مطابقة حية.
## إعادة اعتماد المصدر
توسعة لـ catalog-store تشمل اختبار crates/bi-store/tests/catalog_migration.rs عند تغيّر مشروع الأصل. يُفصل مرجع الأصل القديم الآمن وتظل استخداماته موقوفة حتى لا يرث أي اعتماد أو إذن في القاعدة الجديدة. يسمح باعتماد جديد مستقل بمفتاح نموذج جديد دون إعادة توصيل أي مستهلك قديم. لا تعديل على الترحيلات السابقة لـ 030.

## editor-lock — حجب أوامر التحرير والتنبيه غير المتاحة
الملفات المعتمدة فقط F editor/{WidgetEditorPage.tsx,CardList.tsx,WidgetEditorPage.test.tsx,CardList.test.tsx} وF admin/alerts/{cardIndex.ts,cardIndex.test.ts,CardGroup.tsx,CardGroup.test.tsx} وtarget/pm/editor-lock.{ar,en}.json

نفذ توصيات target/pm/card-safety.txt لحماية الدخول المباشر وحفظ التخطيط ومنع اختيار تنبيه غير مدعوم. تجنب أي تعديل بصري غير لازم عدا منع الإجراءات المحجوبة وإبقاء تحذير واضح. اختبر ونسق مع card-safety.
## قفل التنبيه
time-server يتولى التحقق من قفل جميع تنبيهات اللوحة، عند وجود تنبيه على بطاقة أخرى في اللوحة يجب منع تفعيل المقارنة قبل أن يتعطل ذلك التنبيه إن لم تكن قنواته تدعمها. التطابق مع require_shareable وhas_pins.

## preflight — مراجعة الإذن بعد انتظار التنفيذ
الملفات المعتمدة فقط E executor.rs وE executor/checked.rs وS routes/catalog/{calculation.rs,calculation/preflight.rs,models/sample.rs,derived.rs} وS routes/periods/run.rs عند الحاجة للتحقق قبل التنفيذ فقط

اقرأ آخر تنبيه في target/pm/metric-place.txt. استخدم نمط تحقق عند الاستئناف على غرار schema_unless_down_checked لتمرير فحص قبل بدء قراءة خاصة إن انتظرت مقعد المحرك، مع إبقاء حدود التنفيذ وفحص الرد والنتائج والسجل. ركز على مواضع المقياس المستخدم ومعاينة النماذج ومشتقاتها، لا trait ولا مكتبات ولا تغيير سلوك واجهات المحرك القديمة. اختبر سحب الإذن أثناء انتظار المقعد.


## import-pins — تطابق معاينة نقل البريد مع حفظها
الملفات المعتمدة فقط tools/metabase-import/src/mailings/{mod.rs,store.rs,plan.rs} وtools/metabase-import/src/plan/boards.rs وtools/metabase-import/tests/mailings*.rs وtools/metabase-import/tests/mailings/*.rs وD repos/public_links.rs عند ضرورة كشف واجهة قراءة فقط

اتبع target/pm/import-review.md في تضارب البريد على لوحة محلية غير قابلة للتثبيت. اجعل المعاينة تبين التخطي المعلل بما يخالف القيود الجديدة دون منع المستقل أو نسخ تثبيت. استفد من مساعد الفحص داخل المعاملة واختبر.


## import-note — تنبيه ترقية المخزن عند معاينة النقل
الملفات المعتمدة فقط tools/metabase-import/src/{main,lib,report}.rs وS {cli,import_metabase}.rs وdocs/deploy/{metabase,metabase-en}.md وtools/metabase-import/tests/{upgrade_preview,cli}.rs

اتبع target/pm/import-review.md لتوضيح أن القراءة الأولية قد ترقّي الملف حتى دون --apply وأنه لا تُحفظ محتويات النقل حتى التطبيق. حدّث المساعدة والتقرير والوثائق المتأثرة باختصار وتناسق واختبر بعينة مولدة لا بيانات حقيقية. لا تغير خيارات الأمر.
## توسعات الدمج والتسليم
visual-wire يسمح إنشاء frontend/src/api/visualTypes.ts لاستخراج الأنواع المرئية من frontend/src/api/types.ts مع إعادة تصديرها ومراعاة shared_metric.
run-bridge يملك E xlsx/sheet.rs وE xlsx/sheet/validated.rs لتوحيد إخراج ملف Excel من التقاطعات المفحوصة مرة واحدة بالحدود الحالية واختباره، مع الحفاظ على مسار السؤال العادي.
catalog-home يملك F editor/QuestionEditor.tsx لتمرير سياق المجلد الموجود إلى TablePanel عند الحاجة فقط.

## metric-status — تمييز المقياس المتوقف وإعادة اعتماده
الملفات المعتمدة فقط D repos/catalog/metrics.rs وS routes/catalog/metrics.rs وS routes/catalog/metrics/status_tests.rs وfrontend/src/api/catalogTypes.ts وF catalog/{Metrics.tsx,MetricEditor.tsx,metricDraft.ts,Metrics.test.tsx} وtarget/pm/metric-status.{ar,en}.json

أكمل حالة المقياس الموقوف. أضف في GET /catalog/metrics حمولة كائن Metric يضيف علم active:false لمن يملك النشر عن المقياس الموقوف فقط. لا تجعل الحقل جزءا من مدخل المستخدم ولا حق الوصول. افحص أنه يستطيع إعادة اعتماد مقياس انقطع عبر معاينة حتى لو لم تتغير الصيغة. عند فقد حقل يلزم إصلاحه دون إخفاء خيار التعديل عن المدير، امنع الإضافة للوحة عند التوقف، وميز حالة مبلغ سابق غير متاح. لا تكشف للمؤلف غير المأذون. اختبر. دّون العقد سريعًا للمراجع.


## dashboard-tests — حفظ موضع البطاقة عند تبديل التخطيط
الملفات المعتمدة فقط F dashboards/{TabBoard.tsx,arrange/mounted.test.tsx,arrange/ArrangedCards.tsx,ChannelBoard.tsx} لإصلاح الاختبارين المرتبطين بوضع الترتيب فقط

راجع إخفاقي mounted.test.tsx في target/pm/tests7.log وحدّد مصدر استخدام hooks في الاستدعاء العادي. عالج الجذر في نطاقك، طبّق قواعد React والتزم اتساق مواضع البطاقة والتقاء الصلاحيات واحتفظ بكل التأكيدات. لا تمس تعديلات card-safety. تجنب تغيير المظهر.
## توافق المعاملات والقيود
توسعة channels-lock إلى D repos/dashboards.rs وD repos/dashboards/analytics.rs وS reports/load.rs واختباراتها لتثبيت سلامة تعريف الفلاتر داخل المعاملة وحجب كامل التقارير عند فشل شرط المشاركة. لا تُنقل صلاحيات إلى محتوى أحدث.
توسعة filter-wire في tools/metabase-import/src/dashboard_filters.rs لفصل مسؤولية في دالة filters عند تجاوز ٦٠ سطرًا.
توسعة save-bridge في D repos/questions/{write,place}.rs لمطابقة السؤال ومواضعه داخل المعاملة في الوضع المتعدد والفترة عند الإدراج والتحويل، وتنسيق D repos/widgets/link_checks.rs مع link-save، مع احتفاظ الأخير بملكية ذلك الملف.
## إعادة تصميم موضعية بناء على الفحص
filter-view يُسمح له أيضًا F dashboards/{ValueListContent.tsx,ValueListPanel.tsx,ValuePanelShell.tsx,ValueRows.tsx} لضبط مقاسات أهداف اللمس والبحث عند ارتباط الفلاتر. احتفظ بالتجربة المستقلة وإظهار الأسماء كاملة.
## استجابة ملاحظات المراجع للأفعال الأساسية
link-return يتولى مشكلة تغيّر موضع البطاقة بعد الرجوع ويُسمح له بتوسعة F dashboards/{DrillNote.tsx,useFilterNote.ts,DrillProvider.tsx} لمراجعة تفاعل الإشعار المؤقت، دون اختلاق إجراء تراجع غير متاح.

## tap-area — توحيد مساحة ضغط إجراءات اللوحة
الملفات المعتمدة فقط F dashboards/{CardStates.tsx,TabStrip.tsx,MarkButton.tsx,DashboardTabs.test.tsx} وF editor/EditorHeader.tsx

راجع أول target/pm/design-links.md. أصلح كل حالات النص واللمس لهذه الملفات: حد أدنى ٤٤×٤٤ دون تداخل أو قص حتى عند ٣٢٠، و٧٦٨ باللمس، وللعلامة غير المرتبطة عند غياب الرابط. لا تعتمد على max-phone وحده. لا تصغر النص أو تخف التبويب أو تحجب إجراءً. يختبر المراجع بعدك.


## editor-fit — وضوح اسم الوجهة والمحرر على الجوال
الملفات المعتمدة فقط F editor/{BoardLinkEditor.tsx,ClickGroup.tsx,ClickGroup.test.tsx,WidgetEditor.tsx,CardEditor.tsx,SettingsColumn.tsx} وtarget/pm/editor-fit.{ar,en}.json

راجع target/pm/design-links.md وصور narrow-ar ولقطات الحقول. أظهر اسم الوجهة المختارة كاملاً في موضع مفيد حتى عندما تضيق قائمة الاختيار، وتتبّع تجاوز العرض بمقدار ١ في المحرر العربي. لا تضع overflow: hidden على الصفحة ولا تصغير. احتفظ بعمل المحرر للآخرين واختبر.
## استكمال المستورد
import-pins يملك tools/metabase-import/src/{mailings/alerts.rs,mailings/reports.rs,report/mailings.rs} لتخطي الاشتراك والتنبيه غير المؤهلين بسبب واضح في التخطيط دون إعادة توجيه. يتولى إصلاح عيّنة mailings_pins.rs في lint3.log.
import-note يملك docs/deploy/{install,local-trial}.md وtools/metabase-import/src/plan/{folder,questions}.rs لتقييد نفي الكتابة المطلق مع إبقاء الخيارات كما هي.
## استكمال أهلية الإجراءات
يوسّع editor-lock إلى F admin/alerts/{useEditorData.ts,AlertEditorPage.tsx,useEditorData.test.ts,AlertEditorPage.test.tsx} لتمييز الرابط المباشر إلى بطاقة موجودة غير متاحة للتنبيه عن الحذف دون كشف بيانات محجوبة، ويمتد إلى F admin/reports/{reportDraft.ts,reportDraft.test.ts} لمنع المعاينة والجدولة حيث يرفضهما الخادم وإظهار السبب. لا توسيع لطريقة الإرسال. يكمل card-safety تطابق شرط جرس اللوحة عند ربط الفلاتر ضمن ملفاته. يحتفظ التنزيل الجماعي بالمنع الآمن على مستوى اللوحة كما هو.
## اختبار المنع قبل التسليم
يوسّع channels-lock إلى S reports/run.rs لإعادة التحقق من أهلية الحمولة المحمّلة لحظة تسليم كل رسالة دون حجب فتح سجل الفشل. ويقوم run-bridge داخل اختباره المصرّح به بتأكيد رفض التحميل نفسه للمؤشرات الخاصة مع استمرار منع استعلام المصدر أو كشف أي نتيجة مخزّنة.
## design-notices — مراجعة مستقلة لأهلية البريد والتنبيهات
الملفات المعتمدة فقط target/qa-notices/visual.py وtarget/pm/design-notices.md وأخيراً docs/reports/analytics-notices-design.md

راجع بصريًا كمراجع مستقل الإجراءات المتأثرة مباشرة في محرر التنبيهات والتقارير. جهز الآن visual.py المماثل تمامًا لعقد target/qa/usage.md وtarget/qa/shared.py مع --smoke وsummary.json، للاستخدام من المدير بصورة headless مع بيانات مصطنعة فقط. اختبر بقاء إتاحة اللوحة العادية وتفسير المنع للمرتبطة والفترة والمقياس والمحوري وإتاحة الإجراءات المأذونة ودليل إعادة المحاولة والتحميل والفراغ والخطأ والبيانات. عربي وإنجليزي فاتح وداكن وجوال وحاسوب وتكبير ولوحة مفاتيح وقياسات. راجع نطاق editor-lock المتوسع والتنسيق معه بملفك، لا تنفذ المتصفح ولا تكتب قرارًا حتى تستلم الأدلة.


## audit-publish — مراجعة مستقلة لسلامة النشر وسحب الاعتماد
الملفات المعتمدة فقط target/pm/audit-publish.md

راجع قراءةً في مجهر فقط تدفّق نشر النموذج والمقياس واستخدامهما عند سحب الصلاحيات وبين المعاينة والحفظ والتشغيل مع التوازي. ركز على صحة منتج ٢٫١٢ ووجود التغطية من الاختبارات. سجّل فقط انحرافات محددة مثبتة باسم الملف والموضع والعقد، وأولوياتها أو نتيجة سلامة واضحة. لا تشغيل ولا تعديل للمنتج أو الاختبارات.


## audit-wires — تدقيق توافق عقود شاشات التحليل مع الخادم
الملفات المعتمدة فقط target/pm/audit-wires.md

قارن عقود API الفعلية في Rust وTypeScript والقيود والتسميات مع ما تمثله محاكاة target/qa-* لكل من المقارنة والمحوري والفلاتر والروابط. ابحث عن انحرافات تؤدي لإخفاق الاستخدام الحقيقي أو الاعتماد المبني على بيانات مختلفة. وثّق المسار والموضع والسلوك المثبت والتوصية وأولوية الإصلاح فقط دون تشغيل أو تعديل للمنتج أو الأدلة.


## audit-catalog — تدقيق تشغيل الفهرس من السؤال إلى اللوحة
الملفات المعتمدة فقط target/pm/audit-catalog.md

راجع ساكنًا تطابق عقود API في Rust مع TypeScript وما تحاكيه target/qa-models وtarget/qa-metrics، وإتاحة دخول الفهرس من المنتج والوصول للأسئلة المشتقة ونشر المقياس واستخدامه، وآثار فقد الإذن. اذكر حالات عدم التطابق المؤثرة بموضعها ودليلها وأولويتها. لا تعديل ولا تشغيل.


## إدارة الاستكمال من 24 ديسمبر 2026
انتقلت الإدارة إلى محادثة Claude Code واحدة تملك التجميع والفحوص والتسليم، ومعها منفّذ أو مراجعان في وقت واحد على الأكثر. لا تعود محادثات Codex السابقة. تبقى الشرائح أعلاه كما هي، وتُضاف إليها الملفات التالية لأن إصلاح الخلل أو إثبات الجاهزية احتاجها:

| الملفات | السبب |
|---|---|
| `.github/workflows/check.yml` و`justfile` و`Dockerfile` (مرحلة `upgradecheck` وحدها) و`scripts/upgrade-check.mjs` و`scripts/upgrade-linux.sh` | الفحوص الثقيلة تجري على أجهزة GitHub بدل جهاز المالك، ومعها الترقية من الإصدار المنشور والرجوع إليه |
| `AGENTS.md` والقسم 4 من `PROJECT_PLAN.md` | سطر واحد يذكر فحص GitHub ومتى يكفي |
| الأقسام 0 و6 و7 و8 من `PROJECT_PLAN.md` | تسجيل قرار الميزات الست وترحيل `030` ومسارات الخادم الجديدة |
| S `routes/widgets.rs` و`routes/widgets/{target,execute}.rs` | الملف تجاوز 350 سطراً، فانتقلت البطاقة المفتوحة وتشغيلها إلى ملفين بلا تغيير في السلوك |
| S `routes/questions/run.rs` و`routes/questions/tests/runs.rs` | سؤال يُنقل أو يُحذف أثناء تشغيله كانت نتيجته تصل. ملفات النتيجة جديدة في 2.12 فأُغلق المسار كله |
| S `test_support/{mod,queue}.rs` و`routes/catalog/{calculation/preflight,models/sample}.rs` | أداة اختبار واحدة للانتظار في الطابور بدل نسخة ثانية منها |
| S `alerts/{draft,measure,field_tests}.rs` و`reports/{load,run}.rs` | التنبيه والتقرير يعيدان فحص اللوحة قبل كل رسالة، ويُكتب سبب التوقف |
| D `repos/dashboards.rs` و`repos/dashboards/analytics.rs` و`repos/public_links.rs` و`repos/questions/{place,write}.rs` و`tests/dashboard_analytics.rs` | رفض تغيير فلتر يكسر بطاقة فترة أو مقياساً مشتركاً، داخل معاملة الحفظ نفسها |
| `tools/metabase-import/src/mailings/{mod,protected,store,alerts,reports}.rs` و`src/report.rs` و`src/report/mailings.rs` و`tests/mailings_pins.rs` | المعاينة قبل الاستيراد كانت تَعِد بتنبيهات يرفضها الحفظ |
| F `admin/alerts/{cardIndex,useEditorData}.ts` و`AlertEditorPage.tsx` و`CardGroup.tsx` واختباراتها | رابط قديم إلى بطاقة لا تقبل تنبيهاً يذكر السبب بدل «البطاقة محذوفة» |
| S `error.rs` و`rbac/locks.rs` و`routes/catalog/placement.rs` و`routes/periods/calendar/segments.rs` وF `api/{errors,queryClient}` و`catalog/{PlaceMetric.tsx,placeDraft.ts}` و`editor/FiltersSection.tsx` واختباراتها | رفض متوقع كان يغلق التطبيق كله للمدير أو يقول «بعض الحقول غير صحيحة». صار لكل سبب رمز ونص، ولا يغلق الصفحةَ إلا فقد الحق |
| S `error.rs` و`query/{pivot,saved_filter_tests}.rs` و`query/unattended/analytics{,_tests}.rs` و`rbac/locks.rs` و`routes/periods/**` و`routes/catalog/{placement,calculation}/**` و`routes/widgets/{analytics_export,analytics_pivot_tests}.rs` و`routes/export/result.rs` و`routes/admin/{dashboards,widgets,public_links_tests}/**` | رموز رفض تسمّي السبب، بدل منع عام كان يغلق التطبيق كله على المدير |
| S `routes/questions/model_source{.rs,/tests.rs}` وD `repos/questions/{mod,place,write}.rs` و`tests/field_{board,lock,question,widget}_revision.rs` | اختبارات نُقلت إلى ملفها، ودوال كتابة حُذفت لأن الاختبارات وحدها كانت تستعملها |
| F `api/{errors,queryClient.test}.ts` و`export/{useExportJob,pdf/runCards}.ts` و`dashboards/{AnalyticCard,ValueNotes}.tsx` و`questions/QuestionPage.tsx` و`results/useResultTools.tsx` واختباراتها | الصفحة تُغلق عند فقد الحق فقط، والتعارض يوصف بما حدث، والنسخ يتوقف بعد فشل التحديث وللمحوري بمستويات |
| F `editor/{PreviewArea,PreviewDrill,TableDisplay}.tsx` و`editor/{keptMounted,useCardRuns}.test.tsx` | معاينة واحدة تبقى مركبة، فلا يضيع التركيز ولا زر إعادة المحاولة |
| F `admin/EditorHeader.tsx` و`admin/alerts/{AlertEditor,EditorSettings,NumberNow}.tsx` و`admin/reports/**` و`mail/{DateValueEditor,EmailPreview}.tsx` و`workspace/shell.ts` و`components/ErrorState.tsx` و`dashboards/{filterChip.ts,rows/RowsScope.tsx}` | ملاحظات مراجع التصميم على محرري البريد: 44 بكسل للمس، وتبويبان في العرض الضيق، وشريط حفظ على حافة الصفحة |
| F `dashboards/charts/{kpiParts,PivotSourceView}.tsx` و`catalog/ModelEditor.tsx` واختبارات `catalog/` و`dashboards/charts/` | ملاحظات مراجع التصميم على المجموع والمحوري ومحرر النموذج |
| F `components/AppLayout{,.test}.tsx` | عنوان مخفي لقارئ الشاشة كان يمد المستند تحت النافذة، فيخرج الشريط العلوي منها عند القفز إلى حقل ناقص |
| F `editor/{QuestionEditor,EditorHeader,WidgetRow,BuilderSide}.tsx` و`catalog/CatalogPage.tsx` و`dashboards/{ValueListFilter.tsx,charts/PivotLevelsGrid.tsx}` و`admin/{roles/LevelControl,users/UserRow,reports/TimingGroup}.tsx` واختباراتها | كلمات مكسورة وأسماء بلا مكان ظهرت في جولة على خادم حقيقي بعد مراجعة الشاشات |
| F `workspace/TopBar.tsx` و`admin/alerts/AlertsPage.tsx` و`admin/querylog/FilterChip.tsx` و`mail/CountSegments.tsx` و`dashboards/arrange/ArrangeChrome.tsx` واختباراتها و`DESIGN.md` | أربعة عيوب عند 320 بكسل ظهرت في الجولة نفسها |
| E `lending.rs` و`lib.rs` و`mysql/{read,catalog,session}.rs` و`postgres/session.rs` و`tests/{leaving/mod,live_session,live_postgres,sqlite_defence}.rs` والقسم 7 من `PROJECT_PLAN.md` | عطل قديم أُكد على MySQL حقيقية: من يغادر أثناء وصول نتيجة كبيرة يترك اتصالًا عالقًا. الإصلاح منقول من `track/perf-light` وحده |
| F `editor/completion.test.ts` | كان ينجح أو يفشل بحسب سرعة الجهاز. صار ينتظر اكتمال التحليل |
| `docs/deploy/{install,backup}.md` و`docs/releases/{features.json,v2.12.0.md}` و`docs/{progress.md,roadmap.html,metabase-progress.html}` | خطوات الترقية والرجوع، وسجل الميزات السبع |
| `README{,.ar}.md` و`docs/deploy/{fields,fields-en,install,mcp,metabase,metabase-en}.md` | قواعد سارية كانت منسوبة إلى ٢٫١١ وحدها |

أربع مراجعات مستقلة بالقراءة: الصلاحيات في كل القنوات، وتطابق الخادم والواجهة ومحاكاة الشاشات، والاستيراد من Metabase، وآخر الكود والوثائق. نتائجها في [التقرير](../reports/analytics-212.md).
