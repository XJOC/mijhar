# المسار: web-last

| | |
| --- | --- |
| المرحلة | 8 (عيوب الواجهة التي كشفها `release-check`) |
| الفرع | `track/web-last` |
| الـworktree | `../mijhar-wt/web-last` |
| يعتمد على | `release-check` و`web-workbench` (مدموجان) |
| يعمل بالتوازي مع | `csv-datetime` (في `crates/bi-engine/`)، و`web-bench-fix` (في `features/editor/` و`AppLayout.tsx`) |

## الهدف
ستة عيوب في الواجهة من قائمة العيوب في `docs/reports/release-check.md` (البنود 1 و2 و3 و5 و6 و7). اقرأ كل بند هناك قبل شريحته: فيه ما فُعل وما شوهد والملف المرجّح والصورة. المرجع الشكلي `DESIGN.md`.

## الملفات المسموح تعديلها
* `frontend/src/features/dashboards/**`
* `frontend/src/features/explorer/**`
* `frontend/src/components/DataTable.tsx` واختباره، ومكوّن حالة الخطأ الموجود في `frontend/src/components/` واختباره
* `frontend/index.html` و`frontend/public/**`: للأيقونة فقط
* `frontend/src/i18n/ar.json`

لا تلمس `crates/` ولا `features/editor/` ولا `styles/tokens.css` ولا `DESIGN.md`. لا حزمة جديدة. أي قرار شكلي لا يحسمه `DESIGN.md` يمر بالـskill `impeccable`، ويُذكر في التقرير.

## قرارات محسومة (من المدير)
* القيمة المنطقية (`true` و`false` من `TINYINT(1)`) تُعرض في جداول الواجهة "نعم" و"لا" من `ar.json`. CSV لا يتغير.
* صفحة `not_found` تعرض رابط رجوع إلى الرئيسية بدل زر الإعادة، لأن الإعادة لا تفيد.

## الشرائح (commit لكل شريحة على الأقل، والاختبار الفاشل أولاً)

### 1. تلميح الرسم لا يخرج من البطاقة (متوسط)
موضع التلميح يُحسب من عرضه الفعلي وعرض البطاقة، لا من نسبة ثابتة. يبقى كاملاً داخل البطاقة عند كل نقطة، وعند 390.
**اختبار `vitest`** لدالة الموضع: بطاقة 340px وتلميح 150px عند 10% و46% و90% من العرض، وبطاقة عريضة.

### 2. تذييل قائمة الأعمدة يعرض وقت آخر تنفيذ
كما في فقرة Bar list في `DESIGN.md`: المجموع ووقت التنفيذ معاً.

### 3. أيقونة التبويب
ملف SVG واحد من علامة التطبيق الموجودة في الترويسة، و`<link rel="icon">` في `index.html`. بعد `just release` يرد طلب الأيقونة بنوع صورة لا HTML، ولا مخالفة CSP. إن لم يخدمها الخادم دون تعديل في `crates/`، فتوقف واكتب ذلك في التقرير.

### 4. القيمة المنطقية بالعربية
في `DataTable` (بطاقة الجدول والمستعرض). **اختبار `vitest`.**

### 5. جدول المستعرض يملأ الشاشة
عند 1440 يأخذ الجدول الارتفاع المتاح من الشاشة بدل نحو 8 صفوف، وعمود التاريخ والوقت لا يُقص ما دام في الجدول عرض فارغ. بطاقة الجدول في اللوحة لا تتغير.

### 6. رابط الرجوع في `not_found`
للوحة غير موجودة وللصفحة غير الموجودة.

## شرط القبول
* `just check` يمر، و`git status --short` فارغ قبل الدمج.
* كاشف Impeccable: `.claude/skills/impeccable/scripts/impeccable detect --json frontend/src` بلا نتائج.
* **تحقق بصري إلزامي:** قاعدة MySQL من `scripts/test-db.compose.yml` باسم compose `mijhar-last-db` ومنفذ 33231 (فيها عمود `TINYINT(1)` و`DATETIME`)، والخادم `cargo run -p bi-server --features dev-login` على `BIND_ADDR=127.0.0.1:8098` مع `PUBLIC_URL=http://web-last.localhost:5188`، والواجهة `DEV_API_PROXY=http://127.0.0.1:8098 npx vite --host 127.0.0.1 --port 5188`. صورة قبل وبعد لكل شريحة بالمقاسين 1440x900 و390x844، في `docs/reports/web-last/` (PNG، كل صورة تحت 400 KB). اذكر ما رأيته فعلاً وما لم تستطع.
* قاعدة القرص (AGENTS.md و-10): مسار واجهة، فيبني الخادم في المجلد المشترك `CARGO_TARGET_DIR="$PWD/../target"` بعد `cargo clean -p bi-engine -p bi-store -p bi-server -p metabase-import`، ولا `target/` داخل المسار. إن بنيت `--release` للشريحة 3 فاحذف `target/release` بعده. بعد الدمج أوقف الخادمين واحذف حاويات Docker التي أنشأتها.
* ادمج نفسك حسب AGENTS.md القسم و-2، وتقرير الإغلاق في `docs/reports/web-last.md`.
