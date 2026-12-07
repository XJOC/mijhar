# المسار: web-editor

| | |
| --- | --- |
| المرحلة | 6 (محرر SQL وشاشة البطاقة) |
| الفرع | `track/web-editor` |
| الـworktree | `../mijhar-wt/web-editor` |
| يعتمد على | `server-query` و`web-charts` و`web-admin` (مدموجة) |
| يعمل بالتوازي مع | `web-dashboards` و`web-admin-extras` في `frontend/` |

## الهدف
شاشات المدير لبناء اللوحة: تعريف فلاترها، وقائمة بطاقاتها (ترتيب وعرض وحذف)، وشاشة البطاقة بمحرر SQL ومعاينة ونوع الرسم والمحاور. المرجع: الأقسام 4-ج و5 و8 و9 في `PROJECT_PLAN.md`، و`docs/reports/server-query.md` و`docs/reports/web-admin.md` و`docs/reports/web-charts.md`.

## الملفات المسموح تعديلها
* `frontend/src/features/editor/**` (جديد)
* `frontend/src/features/admin/dashboards/DashboardRow.tsx`: رابط "تحرير البطاقات" فقط
* `frontend/package.json` و`package-lock.json`، و`scripts/approved-deps.txt`: حزم CodeMirror فقط (أدناه)
* **ملفات مشتركة، إضافة سطور فقط بلا تعديل سطر موجود:** `frontend/src/App.tsx` و`frontend/src/api/types.ts` و`frontend/src/i18n/ar.json`

لا تلمس `features/dashboards` (ومنها `charts/`: استعملها كما هي) ولا باقي `features/admin` ولا `features/auth` ولا `crates/`. صفحة اللوحة للمشاهد عمل `web-dashboards`.

## قرارات محسومة (من المدير)
* **CodeMirror 6** في القسم 3 يشمل حزمه الأساسية اللازمة للمحرر: `@codemirror/lang-sql` و`@codemirror/view` و`@codemirror/state` و`@codemirror/commands` و`@codemirror/language` و`@codemirror/autocomplete`. أضف ما تستعمله فعلاً فقط، بسطر لكل حزمة في `approved-deps.txt`. لا `codemirror` الجامعة، ولا غلاف React، ولا ثيم جاهز.
* **المحرر يُحمَّل كسولاً** (`React.lazy` على مسارات هذا المسار): المشاهد لا ينزّل CodeMirror.
* **الإكمال من `/schema`:** بعد `git merge main` قبل الشريحة 5، إن كان `GET /projects/:id/schema` في القسم 8 فابنِ الإكمال عليه. إن لم يكن، اكتفِ بكلمات SQL واذكر ذلك في التقرير؛ لا تخمّن شكلاً.

## قواعد خاصة بالمسار
* **المسارات:** `/admin/dashboards/:id` (فلاتر اللوحة وبطاقاتها)، و`/admin/dashboards/:id/widgets/new`، و`/admin/widgets/:id`. كلها داخل `AdminGuard`.
* **أنواع `api/types.ts`** تطابق القسم 8 حرفياً. إن خالف الخادم الخطة، توقف واكتبه في التقرير.
* **استعلام اللوحة:** `useDashboard` الموجود بمفتاحه. كل تعديل ناجح يبطله ويبطل `/workspace/tree` عبر `useAdminMutation`.
* **الفلاتر:** الاسم يطابق قاعدة الخادم (`names_are_valid`)، والنوع، و`multiple`، و`allowed_values`. تُحفظ عبر `PUT /admin/dashboards/:id` مع العنوان والوصف كما هما.
* **المعاينة:** `POST /projects/:id/preview-sql` بالـSQL وتعريف الفلاتر وقيم تجريبية يكتبها المدير. بزر صريح، لا عند كل تعديل. النتيجة تُعرض بـ`ResultChart` و`KpiCard` و`DataTable` بنوع الرسم والمحاور المختارة، فيرى المدير البطاقة كما سيراها المشاهد.
* **المحاور:** `x` و`y` تُختاران من أعمدة آخر معاينة ناجحة. بلا معاينة يبقى المحفوظ كما هو.
* **أخطاء SQL** (`blocked` و`template_*` و`sql_*` والمهلة) تظهر تحت المحرر بنص مترجم عبر `errorMessage`. لا يُمنع الحفظ بسبب معاينة فاشلة، لكن يُنبَّه المدير.
* **المحرر** `ltr` دائماً وبخط ثابت العرض من tokens. المتغيرات `{{name}}` والكتل الاختيارية تُميَّز لوناً إن أمكن بلا حزمة إضافية.
* **قائمة البطاقات:** النقل لأعلى وأسفل يعيد ترقيم `position` كما فعل `web-admin` للمجلدات، والعرض من 1 إلى 4، والحذف بـ`ConfirmAction`.
* النماذج عبر `components/form.tsx`. لا `window.confirm` ولا `alert`.
* المنطق الصافي (النموذج إلى جسم الطلب، والتحقق، وإعادة الترقيم، واقتراحات الإكمال) دوال تُختبر بـ`vitest`.

## الشرائح (commit لكل شريحة على الأقل)

### 1. صفحة تحرير اللوحة: الفلاتر
### 2. قائمة البطاقات: الترتيب والعرض والحذف
### 3. شاشة البطاقة: المحرر والحفظ
### 4. المعاينة ونوع الرسم والمحاور
### 5. الإكمال التلقائي

## شرط القبول
* `just check` يمر، و`git status --short` فارغ قبل الدمج.
* **تحقق بصري إلزامي على MySQL حقيقية:** قاعدة من `scripts/test-db.compose.yml` (باسم compose ومنافذ خاصة بك)، وخادم `cargo run -p bi-server --features dev-login` على `BIND_ADDR=127.0.0.1:8081` مع `PUBLIC_URL=http://localhost:5174`، وواجهة `DEV_API_PROXY=http://127.0.0.1:8081 npx vite --port 5174`. جرّب: فلتر جديد، وبطاقة من الصفر حتى المعاينة والحفظ، وSQL يرفضه الحارس، ومتغيراً غير معرّف، وتغيير نوع الرسم والمحاور، والترتيب والحذف.
* اذكر في التقرير ما جرّبته فعلاً وما لم تستطع، وحجم الحزمة الأساسية وحزمة المحرر (gzip) قبل وبعد.
* `export CARGO_TARGET_DIR="$PWD/target"` قبل أي أمر cargo.
* ادمج نفسك حسب AGENTS.md القسم و-2، وتقرير الإغلاق في `docs/reports/web-editor.md`.
