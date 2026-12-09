# المسار: share-xlsx

| | |
| --- | --- |
| المرحلة | الإصدار الثاني، مطابقة Metabase البند 7: تصدير Excel، الخادم وخياره في الواجهة (الخطة 2.24) |
| الفرع | `track/share-xlsx` |
| الـworktree | `../mijhar-wt/share-xlsx` |
| يعتمد على | `main` بعد دمج `drill-server` و`share-pdf` (قائمة التنزيل ولوحة التصدير موجودتان) |
| يعمل بالتوازي مع | `drill-web` (واجهة) |

## الهدف
بعد هذا المسار تصدّر البطاقة ملف Excel، وتصدّر اللوحة (كلها أو تبويبها) مصنّفاً فيه ورقة "عن الملف" وورقة لكل بطاقة. الخادم يكتب الملف صفاً صفاً على القرص بـ`rust_xlsxwriter`، والواجهة تضيف "Excel" إلى قائمة التنزيل ولوحة التصدير اللتين بناهما `share-pdf`.

**العقد:** `PROJECT_PLAN.md` القسم 3 (سطر Excel)، والقسم 8 فقرة "التصدير إلى Excel وPDF" بكل بنودها (المساران، والخلايا، والورقة، والذاكرة، والترويسات)، ورموز أخطاء الخطة 2.24 الخاصة بالتصدير. التصميم: `docs/design/share.md` أقسام "The Excel workbook" وما يخص Excel في "Export panel" و"The receipt strip".

## الشرائح (اختبار فاشل أولاً في كل واحدة)
0. **إصلاح PDF على الخادم الحقيقي (من تقرير `share-pdf`):** `CSP` في `crates/bi-server/src/assets.rs` يمنع WebAssembly، فزر PDF يفشل خارج Vite. أضف `script-src 'self' 'wasm-unsafe-eval'` (لا `unsafe-eval`)، و`application/wasm` لامتداد `wasm` في `content_type`، وحدّث اختبار الترويسة. تحقق مرة على الخادم الحقيقي بـ`frontend/dist` أن PDF لوحة ينزل.
1. **المكتبة والكاتب:** `rust_xlsxwriter` في `[workspace.dependencies]` بلا الميزات الافتراضية ومعه `constant_memory`، و`tempfile` تبعية إنتاج لـ`bi-engine` أو `bi-server` بحسب مكان الكاتب، وسطر المكتبة في `scripts/approved-deps.txt`. كاتب Excel مخرج ثالث بجانب `csv.rs` و`json.rs` في `bi-engine`، بقواعد الخلايا في العقد: أنواع MySQL الشائعة كلها (AGENTS.md ب) وPostgreSQL، و`DECIMAL` بأكثر من 15 خانة نصاً، والتواريخ خلايا تاريخ، و`NULL` فارغة، ونص يبدأ بـ`=` يبقى نصاً. `max_rows` و`max_bytes` كما في CSV.
2. **تصدير البطاقة:** `POST /widgets/:id/export.xlsx` بكل ما في `export.csv` (الصلاحية والحدود والترويسات والسجل)، بلا تكرار: افصل ما يشترك فيه المساران في دالة واحدة.
3. **تصدير اللوحة:** `POST /dashboards/:id/export.xlsx`: "عن الملف"، والبطاقات واحدة بعد أخرى، وبطاقة فاشلة تُترك وتُذكر، و`X-Export-Report`، و`Semaphore` بخانة (`429 export_busy`)، وسقف 120 ثانية (`504 export_timeout`) و64 MB (`export_too_large`)، و`422 export_all_failed`. أسماء الأوراق (31 حرفاً، والمحارف الممنوعة، والمكرر). الضغط في `spawn_blocking`، والرد من الملف المؤقت قطعاً، والملفات تُحذف في كل نهاية (نجاح وفشل وانقطاع العميل)، واختبار لكل نهاية.
4. **الرموز:** في مكان بناء الأخطاء الوحيد، وسطور `errors.<code>` في `ar.json` و`en.json` (AGENTS.md و-4).
5. **الواجهة:** "Excel" في قائمة التنزيل ولوحة التصدير، وحالات الشريط (يجري بالثواني، وجاهز، وناقص من `X-Export-Report`، وفشل). التنزيل بـ`fetch` وBlob كما يفعل CSV. اختبار `vitest` لقراءة `X-Export-Report`.
6. **على MySQL حقيقي (`just test-db`):** مصنّف لوحة من 3 بطاقات إحداها تنتهي مهلتها: الرد 200، والترويسة تذكر الفاشلة، والملف يبدأ بتوقيع ZIP. أنواع الخلايا تُختبر آلياً في الكاتب (الشريحة 1) بلا مكتبة قراءة. وافحص الملف نفسه يدوياً مرة (`unzip -p file.xlsx xl/worksheets/sheet2.xml`) وضع مقتطفاً منه في التقرير.

## الأداء
* ذاكرة ثابتة مهما كبر الملف: صف واحد في الذاكرة، والباقي في الملف المؤقت. `just mem` قبل الإغلاق ومعه تصدير لوحة من 5 بطاقات بـ5,000 صف لكل واحدة (AGENTS.md هـ-4). سجّل RSS قبل وبعد، وذروة الذاكرة أثناء التصدير.
* مصنّف لوحة واحد في كل لحظة، والبطاقات تتتابع، فلا يأخذ التصدير أكثر من خانة واحدة من خانات التزامن.
* القرص: حد 64 MB من نص الخلايا للمصنّف، والملفات تُحذف دائماً. اختبار يعدّ ملفات المجلد المؤقت قبل التصدير وبعده.

## الملفات المسموح تعديلها
* `crates/bi-engine/src/**` (الكاتب) و`crates/bi-engine/Cargo.toml`.
* `crates/bi-server/src/**` (المساران، والقفل، والرموز، وسطر `CSP` في `assets.rs`) و`crates/bi-server/Cargo.toml` و`crates/bi-server/tests/**`.
* `Cargo.toml` في الجذر (سطر `rust_xlsxwriter`، وسطر `tempfile` إن احتاج تبعية إنتاج) و`Cargo.lock`، و`scripts/approved-deps.txt`.
* `frontend/src/features/dashboards/**` و`frontend/src/features/export/**` (خيار Excel فقط) و`frontend/src/api/**`.
* `frontend/src/i18n/ar.json` و`frontend/src/i18n/en.json`.
* `scripts/mem-load.sh` و`scripts/mem-seed.sql` إن لزم.
* `docs/reports/share-xlsx.md`.

**الممنوع:** لا مكتبة غير `rust_xlsxwriter`. لا تلمس `features/editor/` ولا `features/admin/`.

## الفحوص
* `export CARGO_TARGET_DIR="$PWD/target"`، و`just check` كاملاً.
* `just test-db` بـ`MYSQL_PORT=33521 MARIADB_PORT=33522 COMPOSE_PROJECT_NAME=mijhar-share-xlsx`.
* `just mem` بـ`PORT=8181` وMySQL مؤقتة على 33523 (حاوية `mijhar-xlsx-mem-mysql`). يُحذف `target/release` والحاويات بعده.
* افتح ملف لوحة واحداً بـ`qlmanage -p` أو حوّله، وضع صورة ورقتيه الأوليين في `docs/reports/share-xlsx/`.
* لا تلمس الخادم على 8080.

## الإغلاق
كما في `AGENTS.md` البند و: التقرير بالعربية في `docs/reports/share-xlsx.md` (ومنه حجم الملف التنفيذي قبل المكتبة وبعدها)، ثم `git merge main`، ثم `just check`، ثم `--ff-only`، ثم حذف `target/` وحاوياتك.
