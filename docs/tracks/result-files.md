# نسخ نتائج السؤال وتنزيلها

طلب المالك (2026-12-22): من يكتب سؤالًا أو SQL يقدر ينسخ النتائج أو ينزّلها. الصيغ: Excel وCSV وJSON.
قراره: العمل في فرع مستقل `track/result-files`. لا يُدمج في `main` قبل أن يطلب، وطلب الدمج في اليوم نفسه.

## المطلوب
1. زر **نسخ** وزر **تنزيل** في محرر السؤال ومحرر البطاقة (المنشئ وSQL)، وفي صفحة السؤال المحفوظ.
2. النسخ مما هو على الشاشة، بلا استعلام جديد: أسماء الأعمدة ثم الصفوف، بفاصل Tab، ويُلصق في Excel وGoogle Sheets.
3. التنزيل يشغّل الاستعلام مرة واحدة بحدود القاعدة، ويُسجَّل `export`.
4. معاينة المنشئ مقصوصة عند 100 صف: النسخ يأخذ المئة ويقول ذلك، والتنزيل يأخذ السؤال كاملًا.
5. حماية الصيغ في النسخ كما في CSV.

ليس في هذا المسار: PDF وصورة الرسم وTSV وXML وParquet، ولا حفظ نسخة من النتائج داخل مِجهَر، ولا JSON لبطاقات اللوحات.

## القرارات
* **DRY:** كاتب CSV وExcel وقائمة التنزيل وسطر حالته هي الموجودة. مسار الملف ومسار التشغيل يمران بالفحص نفسه في دالة واحدة لكل منهما.
* **KISS:** زران، بلا نافذة إعدادات.
* **YAGNI:** ثلاث صيغ فقط.
* **SSOT:** من يشغّل يُنزّل. أسماء الأعمدة والقيم خام كما في CSV، ولا يغيّرها إعداد عرض الجدول.
* **JSON:** الخادم يرد بشكل `run` نفسه، والمتصفح يكتبه كائنًا لكل صف. فلا كاتب ثالث في المحرك.

## قبول الأداء
* النسخ: صفر استعلام وصفر طلب.
* التنزيل: استعلام واحد. الصفوف تُكتب مباشرة في مخزن الإخراج أو في ملف Excel مؤقت، بحد `max_rows` و`max_bytes`، وخانة من خانات النتائج حتى آخر قطعة.
* لا مكتبة جديدة. حجم الحزمة الأولى يُقاس قبل وبعد.
* `just mem` قبل الإغلاق، لأن المسار يمس طريق الاستعلام.

## الملفات
* الخادم (`crates/bi-server/src/`): `routes/export/{mod,result}.rs` و`routes/questions.rs` و`routes/questions/{run,field_tests}.rs` و`routes/questions/tests/runs.rs` و`routes/preview.rs` و`routes/mod.rs` و`query/mod.rs`، و`crates/bi-server/tests/sqlite_server.rs`.
* الواجهة (`frontend/src/`): `features/results/*` (جديد)، و`features/dashboards/{DownloadMenu,CardReceipt}.tsx` و`features/dashboards/{cardTools,useCardExport}.ts` و`features/export/receipt.ts` (جديد) و`components/icons.tsx`، و`features/editor/{PreviewArea,PreviewTabs}.tsx` و`features/editor/{usePreview,useBuilderCard,useBuilderPreview}.ts`، و`features/questions/{QuestionPage,QuestionHeader}.tsx`، و`i18n/{ar,en}.json`، واختباراتها.
* الوثائق: `PROJECT_PLAN.md` (العقد وجدول المسارات) و`DESIGN.md` و`docs/tracks/result-files.md` و`docs/reports/result-files.md`.
