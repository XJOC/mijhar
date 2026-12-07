# المسار: web-dashboards

| | |
| --- | --- |
| المرحلة | 6 (صفحة اللوحة) |
| الفرع | `track/web-dashboards` |
| الـworktree | `../mijhar-wt/web-dashboards` |
| يعتمد على | `server-query` و`web-charts` و`web-admin` (مدموجة) |
| يعمل بالتوازي مع | `web-editor` و`web-admin-extras` في `frontend/` |

## الهدف
صفحة `/dashboards/:id` للمشاهد: شبكة البطاقات، وتنفيذ كل بطاقة، وشريط الفلاتر المتزامن مع الرابط، والتحديث، وتصدير CSV. المرجع: الأقسام 4-ج و8 و9 في `PROJECT_PLAN.md`، و`docs/reports/server-query.md` و`docs/reports/web-charts.md`.

## الملفات المسموح تعديلها
* `frontend/src/features/dashboards/**`
* `frontend/src/components/DataTable*`: إصلاحات يكشفها التحقق البصري فقط
* **ملفات مشتركة، إضافة سطور فقط بلا تعديل سطر موجود:** `frontend/src/api/types.ts` و`frontend/src/api/client.ts` و`frontend/src/i18n/ar.json`

لا تلمس `features/admin` ولا `features/editor` ولا `features/auth` ولا `App.tsx` (مسار اللوحة مسجّل فيه أصلاً) ولا `crates/`. لا حزمة جديدة. إنشاء البطاقات وتعديلها وتعريف الفلاتر عمل `web-editor`.

## قواعد خاصة بالمسار
* **استعلام اللوحة:** `useDashboard` الموجود بمفتاحه `['dashboards', id]`؛ لا مفتاح ثانٍ، حتى يبطله تعديل الإدارة.
* **تنفيذ البطاقة:** `POST /widgets/:id/run` بجسم `{"filters": {...}}` (الحقل إلزامي ولو فارغاً) كاستعلام React Query مفتاحه (البطاقة، وقيم الفلاتر). كل بطاقة تُنفَّذ وحدها وتعالج حالاتها الأربع وحدها: بطاقة فاشلة لا تُسقط اللوحة.
* **الشبكة:** 4 أعمدة ثابتة، والترتيب بـ`position` والعرض بـ`width`. على الشاشة الضيقة عمود واحد.
* **الرسم:** عبر `ResultChart` و`KpiCard` و`DataTable` الموجودة. لا منطق رسم جديد خارج `charts/`.
* **الفلاتر:** شريط واحد من `filters` اللوحة حسب `kind` (نص، ورقم، وتاريخ) و`multiple` و`allowed_values` (قائمة اختيار حين تكون غير فارغة). القيم تُكتب في الرابط وتُقرأ منه عند الفتح، وزر "تطبيق" هو ما ينفّذ، لا كل ضغطة مفتاح. القيمة الفارغة تُرسل فارغة ("بلا قيمة").
* **كل بطاقة تعرض:** وقت آخر تنفيذ، وزر تحديث (يعيد الطلب)، وزر CSV، وإشارة ظاهرة حين `truncated`.
* **CSV:** `POST /widgets/:id/export.csv` بالفلاتر نفسها، والتنزيل عبر Blob باسم من عنوان البطاقة. `X-Truncated: true` يُظهر تنبيهاً بعدد الصفوف من `X-Row-Count`.
* كل خطأ عبر `errorMessage`، وكل نص في `ar.json`.
* المنطق الصافي (الفلاتر من الرابط وإليه، وجسم الطلب، ومواضع الشبكة) دوال تُختبر بـ`vitest`.

## الشرائح (commit لكل شريحة على الأقل)

### 1. الصفحة والشبكة وتنفيذ البطاقة
### 2. شريط الفلاتر والرابط
### 3. التحديث ووقت التنفيذ والقطع
### 4. تصدير CSV

## شرط القبول
* `just check` يمر، و`git status --short` فارغ قبل الدمج.
* **تحقق بصري إلزامي على MySQL حقيقية:** قاعدة من `scripts/test-db.compose.yml` (باسم compose ومنافذ خاصة بك)، وخادم `cargo run -p bi-server --features dev-login` على `BIND_ADDR=127.0.0.1:8082` مع `PUBLIC_URL=http://localhost:5175`، وواجهة `DEV_API_PROXY=http://127.0.0.1:8082 npx vite --port 5175`. أنشئ لوحة بفلتر وبطاقة من كل نوع رسم (kpi وline وbar وarea وpie وtable) عبر مسارات `/admin/*`. جرّب في المتصفح كل نوع، والفلتر والرابط، والتحديث، وCSV يُفتح بالعربية سليماً، وبطاقة SQL خاطئ، وبطاقة مقطوعة، ودخول `viewer` بلا صلاحية. هذه أول مرة تُرى الرسوم في متصفح: اذكر كل عيب ولو خارج ملفاتك.
* اذكر في التقرير ما جرّبته فعلاً وما لم تستطع، وحجم الواجهة (gzip) قبل وبعد.
* `export CARGO_TARGET_DIR="$PWD/target"` قبل أي أمر cargo.
* ادمج نفسك حسب AGENTS.md القسم و-2، وتقرير الإغلاق في `docs/reports/web-dashboards.md`.
