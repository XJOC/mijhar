# المسار: web-filter-values

| | |
| --- | --- |
| المرحلة | الإصدار الثاني، مطابقة Metabase، البند 3: الواجهة (الخطة 2.17) |
| الفرع | `track/web-filter-values` |
| الـworktree | `../mijhar-wt/web-filter-values` |
| يعتمد على | `main` بعد commit الخطة 2.17. التحقق البصري ينتظر دمج `server-filter-values` |
| يعمل بالتوازي مع | `store-tabs` و`server-filter-values` (Rust)، و`web-chart-types` و`web-tabs` (واجهة) |

## الهدف
قائمة قيم الفلتر على اللوحة، ومصدر القيم في محرر اللوحة.
* **الشكل:** `docs/design/filter-values-comp.html`، وقواعده في `docs/design/filter-values.md` (قسم Proposed DESIGN.md sections).
* **العقد:** `PROJECT_PLAN.md` القسم 8: `filters[].values_query`، ومسار `GET /dashboards/:id/filters/:name/values`، و`preview-sql` الموجود للمعاينة.

**ما يخالف فيه العقد الصفحة المرجعية، والعقد هو الحاكم** (القسم 0، الإصدار 2.17):
* لا زر تحديث للقائمة. وقت القائمة هو وقت جلبها في المتصفح.
* المتصفح يقرأ رد المسار (بشكل رد `run`): العمود الأول قيمة والثاني تسمية، ويحذف `NULL` والمكرر. عدد أعمدة غير 1 أو 2 يعرض جملة عربية، في القائمة وفي معاينة المحرر.
* معاينة المدير تستعمل `preview-sql`، وتعرض أول 1000 قيمة.
* القائمة تُحمَّل حين يفتح المستخدم الفلتر، لا عند فتح اللوحة.

## الملفات المسموح تعديلها
* `frontend/src/features/dashboards/`: `FilterBar.tsx` و`FilterField.tsx` و`filters.ts`، وملفات جديدة للقائمة، واختباراتها
* `frontend/src/features/editor/`: `FiltersSection.tsx` و`FilterRow.tsx` و`filterInput.ts`، وملفات جديدة لمصدر القيم، واختباراتها
* `frontend/src/api/types.ts`: `DashboardFilter` والنوع الجديد لاستعلام القيم وحدهما
* `frontend/src/i18n/ar.json`: إضافة مفاتيح فقط
* `DESIGN.md`: نقل قسمي "Filter value list" و"Filter values source" والنص الجديد لقاعدة SQL من `filter-values.md`، معدَّلة بما يخالف فيه العقد
* `docs/reports/web-filter-values.md` و`docs/reports/web-filter-values/*.png`

**الممنوع:** لا تلمس `crates/` ولا `styles/tokens.css`، ولا الرسوم والتبويبات (مساران آخران يبنيانها). لا حزمة جديدة.

## الشرائح (commit لكل شريحة، والاختبار الفاشل أولاً)

### 1. القائمة على اللوحة
* دالة صافية: من رد المسار إلى قائمة (قيمة وتسمية)، بحذف `NULL` والمكرر، وجملة المشكلة حين لا يصح عدد الأعمدة.
* البحث بطيّ الحروف العربية كما في `filter-values.md`.
* الاختيار الواحد يُطبَّق فوراً، والمتعدد بزر "تطبيق". القيمة تُكتب في الرابط كما اليوم.
* حالات القائمة: تحميل، وفارغة، وخطأ مع إعادة، ومقطوعة، وقيمة في الرابط ليست في القائمة.

**اختبارات `vitest`:** الدالة الصافية بكل حالة، والبحث، وما يُكتب في الرابط للواحد وللمتعدد.

### 2. مصدر القيم في محرر اللوحة
* ثلاثة مصادر: يكتبها المشاهد، أو قائمة ثابتة، أو من استعلام. للاستعلام: المشروع، والنص، و"معاينة القيم".
* الحفظ يرسل `values_query` أو `allowed_values`، لا الاثنين.

**اختبارات `vitest`:** ما يُرسل عند الحفظ لكل مصدر، وفلتر قديم بلا `values_query` يُفتح ويُحفظ بلا تغيير.

## الأداء والمبادئ
* **الأداء:** لا طلب لقائمة لم يفتحها المستخدم. React Query يحفظ القائمة بإعداد المشروع (`staleTime`، وبلا إعادة عند التركيز). كود القائمة ومحرر المصدر لا يدخل الحزمة الأولى (القسم 2، البند 8). اكتب في التقرير حجم الحزمة الأولى قبل المسار وبعده. قائمة من 1000 قيمة ترسم أول 100 سطر كما في الصفحة المرجعية.
* **DRY:** محرر SQL والمعاينة وحالات التحميل والخطأ من المكوّنات الموجودة.
* **YAGNI:** فلتر يتبع فلتراً آخر، وتسمية للقائمة الثابتة، وبحث في الخادم: لا تُبنى.

## شرط القبول
* `just check` يمر، و`git status --short` فارغ قبل الدمج.
* كاشف Impeccable: `.claude/skills/impeccable/scripts/impeccable detect --json frontend/src` بلا نتائج.
* **تحقق بصري، بعد أن يصل `server-filter-values` إلى `main`** (الملف `crates/bi-server/src/routes/filter_values.rs` موجود بعد `git merge main`). إن لم يصل حين تنتهي مما سبق، لا تدمج: أنهِ ردّك بسطر أوله `WAITING FOR SERVER`، والمحادثة التي أطلقتك تعيدك حين يُدمج.
  * **الإعداد:**
    * قاعدة MySQL من `scripts/test-db.compose.yml` باسم compose `mijhar-filter-values-db` ومنفذ 33351.
    * الخادم: `cargo run -p bi-server --features dev-login` على `BIND_ADDR=127.0.0.1:8140`، مع `PUBLIC_URL=http://web-filter-values.localhost:5198`.
    * الواجهة: `DEV_API_PROXY=http://127.0.0.1:8140 npx vite --host 127.0.0.1 --port 5198`.
  * **الصور:** بالوضع الداكن، بعد تحميل الخط، بحجم الشاشة لا الصفحة كاملة: قائمة مفتوحة باختيار متعدد بالمقاس 1440x900، وهي نفسها بالمقاس 390x844، ومصدر القيم في محرر اللوحة مع المعاينة.
  * **المكان:** `docs/reports/web-filter-values/`، بصيغة PNG، وكل صورة تحت 400 KB.
* **قاعدة القرص (AGENTS.md و-10):** مسار واجهة، فيبني الخادم في المجلد المشترك `CARGO_TARGET_DIR="$PWD/../target"`، وقبل أول `just check` ينفّذ `cargo clean -p bi-engine -p bi-store -p bi-server -p metabase-import`. مسارات أخرى تبني هناك: إن فشل الفحص بملف ناقص في `target`، أعده. بعد الدمج أوقف الخادمين واحذف حاويات Docker التي أنشأتها.
* ادمج نفسك حسب AGENTS.md القسم و-2. مسارا `web-tabs` و`web-chart-types` يضيفان سطوراً إلى `api/types.ts` و`ar.json` و`DESIGN.md`: عند التعارض أبقِ سطور الطرفين.
* تقرير الإغلاق في `docs/reports/web-filter-values.md`.
