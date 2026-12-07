# المسار: decimal-text

| | |
| --- | --- |
| المرحلة | 3 (عيب ظهر في المتصفح: `47.10` تُعرض `47.1`) |
| الفرع | `track/decimal-text` |
| الـworktree | `../mijhar-wt/decimal-text` |
| يعتمد على | `engine-fixes` و`web-dashboards` و`web-explorer` (مدموجة) |
| يعمل بالتوازي مع | `packaging` و`backup` (في `bi-server`) و`web-finish` (في `frontend/`، ملفات أخرى) |

## الهدف
قيمة `DECIMAL` تصل المتصفح بخاناتها كما في القاعدة. اليوم يكتبها المحرك رقماً في JSON فيُسقط المتصفح الأصفار الأخيرة، وCSV سليم. المرجع: القسم 4-ب والقسم 7 البند 3 والقسم 8 في `PROJECT_PLAN.md`، و`docs/reports/engine-fixes.md`، وفقرة "عيوب رأيتها" في `docs/reports/web-dashboards.md` و`docs/reports/web-explorer.md`.

## قرار محسوم (من المدير)
**كل `DECIMAL` يُكتب في JSON نصاً** (`"47.10"`)، قصيراً كان أو طويلاً، فتزول قاعدة "الطويل نصاً والقصير رقماً". `FLOAT` و`DOUBLE` والأعداد الصحيحة كما هي اليوم. CSV لا يتغير. الواجهة هي التي تعامل النص الرقمي كرقم في الرسوم وتعرضه كما هو في الجداول.

## الملفات المسموح تعديلها
* `crates/bi-engine/src/**` و`crates/bi-engine/tests/**`: كاتب JSON واختباراته فقط
* `PROJECT_PLAN.md`: السطر الذي يصف الأرقام في القسم 7 أو 8 فقط
* `frontend/src/api/types.ts`: تعليق `Cell` فقط
* `frontend/src/features/dashboards/charts/chartData.ts` و`kpi.ts` و`format.ts` واختباراتها
* `frontend/src/components/DataTable.tsx`: محاذاة الخلية الرقمية وعرضها فقط

لا تلمس `bi-server` ولا `bi-store` ولا `features/explorer` ولا `features/editor` ولا `charts/chartConfig.ts` (مسار `web-finish` يعمل فيه). لا مكتبة جديدة.

## قواعد خاصة بالمسار
* **المحرك:** لا تحويل عبر `f64` في أي موضع؛ النص الذي جاء من MySQL يُكتب كما هو. لا تخصيص إضافي لكل خلية.
* **الواجهة، دالة واحدة** تقرر هل النص رقم عشري (أرقام وإشارة ونقطة فقط)، وتستعملها الرسوم وKPI والجدول. نص مثل رقم هاتف أو رمز بأصفار بادئة جاء من عمود `VARCHAR` لا يُعرف من هنا أنه ليس رقماً: اذكر في التقرير كيف يتصرف الجدول معه، ولا يُغيَّر نصه أبداً.
* **الجدول يعرض النص كما وصل** (`47.10` تبقى `47.10`) بمحاذاة الأرقام و`tabular-nums`. الرسوم وKPI تحوّله إلى رقم للحساب، وتنسّق الناتج كما تفعل اليوم.
* رقم أطول من دقة `number` في JavaScript: الرسم يقرّبه (مقبول في رسم)، والجدول وKPI بعمود واحد يعرضان النص الكامل.

## الشرائح (commit لكل شريحة على الأقل، والاختبار الفاشل أولاً)

### 1. المحرك
**اختبارات:** `47.10` و`0.00` و`-0.50` و`DECIMAL` من 30 خانة، كلها نص مطابق. `DOUBLE` و`INT` لم يتغيرا. الاختبار الحي في `live_executor.rs` يُحدَّث توقعه.
### 2. الواجهة: الرسوم وKPI
**اختبارات `vitest`:** سلسلة من نصوص عشرية ترسم القيم نفسها التي كانت ترسمها الأرقام، وKPI بعمودين نصيين يحسب نسبة التغير.
### 3. الواجهة: الجدول

## شرط القبول
* `just check` يمر، و`git status --short` فارغ قبل الدمج.
* `just test-db` يمر على MySQL وMariaDB (اسم compose ومنافذ خاصة بك: `COMPOSE_PROJECT_NAME=mijhar-test-decimal MYSQL_PORT=33101 MARIADB_PORT=33102`).
* `just mem 5` يمر، واذكر RSS قبل وبعد.
* **تحقق بصري:** لوحة فيها جدول وKPI ورسم على عمود `DECIMAL(10,2)`، وصفحة مستعرض للجدول نفسه. الخادم على `BIND_ADDR=127.0.0.1:8086` مع `PUBLIC_URL=http://decimal-text.localhost:5179`، والواجهة `DEV_API_PROXY=http://127.0.0.1:8086 npx vite --host 127.0.0.1 --port 5179`.
* قاعدة القرص (AGENTS.md و-10): `export CARGO_TARGET_DIR="$PWD/target"`، وبعد الدمج احذف `target/` وحاويات Docker التي أنشأتها.
* ادمج نفسك حسب AGENTS.md القسم و-2، وتقرير الإغلاق في `docs/reports/decimal-text.md`.
