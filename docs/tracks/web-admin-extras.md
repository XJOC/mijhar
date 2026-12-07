# المسار: web-admin-extras

| | |
| --- | --- |
| المرحلة | 5 (ما تركته تقارير `auth-hardening` و`server-query` و`web-admin` للواجهة) |
| الفرع | `track/web-admin-extras` |
| الـworktree | `../mijhar-wt/web-admin-extras` |
| يعتمد على | `auth-hardening` و`server-query` و`web-admin` (مدموجة) |
| يعمل بالتوازي مع | `web-editor` و`web-dashboards` في `frontend/` |

## الهدف
أربع إضافات صغيرة فوق مسارات موجودة في الخادم. المرجع: القسم 8 في `PROJECT_PLAN.md`، وفقرة "ما يلزم الواجهة" في `docs/reports/auth-hardening.md`، و`docs/reports/server-query.md` و`docs/reports/web-admin.md`.

## الملفات المسموح تعديلها
* `frontend/src/features/auth/**`
* `frontend/src/api/session.ts` و`frontend/src/api/queryClient.ts`
* `frontend/src/features/admin/users/**` و`frontend/src/features/admin/projects/**`
* `frontend/src/features/admin/adminQueries.ts`: إضافة فقط
* **ملفات مشتركة، إضافة سطور فقط بلا تعديل سطر موجود:** `frontend/src/api/types.ts` و`frontend/src/i18n/ar.json` (والاستثناء الوحيد: نص `errors.conflict` في الشريحة 4)

لا تلمس `App.tsx` ولا `features/dashboards` ولا `features/editor` ولا `features/admin/dashboards` ولا `crates/`. لا حزمة جديدة.

## الشرائح (commit لكل شريحة على الأقل)

### 1. العودة إلى الصفحة المطلوبة بعد الدخول
عند `401` يُحوَّل المستخدم إلى `/login?return_to=<المسار>`، والمسار هو `location.pathname + location.search` بـ`encodeURIComponent`. زر الدخول يمرّره إلى `/api/v1/auth/oidc/start?return_to=…`. بلا مسار، أو والمسار `/login` نفسه، لا يُرسل شيء. الخادم يرفض المسار غير المحلي؛ الواجهة لا تكرر الفحص لكنها لا ترسل إلا مساراً يبدأ بـ`/`.
**اختبارات `vitest`:** بناء رابط صفحة الدخول ورابط البدء، ومنه مسار فيه استعلام ومسار فيه حروف عربية.

### 2. فك ربط حساب الدخول
زر في صف المستخدم يرسل `POST /admin/users/:id/unlink` بلا جسم، بتأكيد `ConfirmAction` يشرح أن المستخدم يخرج من كل أجهزته ويربط حسابه عند دخوله التالي. معطّل في صف المدير نفسه مع السطر الشارح الموجود. يظهر للمستخدم المربوط فقط إن كان الشكل في القسم 8 يكشف ذلك؛ إن لم يكشفه فالزر ظاهر دائماً واذكره في التقرير.

### 3. اختبار اتصال المشروع
زر في صفحة المشروع يرسل `POST /admin/projects/:id/test` ويعرض النجاح أو رمز الخطأ مترجماً بجانبه، مع حالة انتظار. يعمل على المشروع المعطّل أيضاً. التلميح يذكّر بأن الرابط في ملف البيئة على الخادم.

### 4. نص `conflict`
`errors.conflict` يصير عاماً ("القيمة مستعملة في عنصر آخر، اختر غيرها")، لأنه يظهر للبريد المكرر أيضاً لا للاسم وحده.

## شرط القبول
* `just check` يمر، و`git status --short` فارغ قبل الدمج.
* **تحقق بصري إلزامي:** خادم `cargo run -p bi-server --features dev-login` على `BIND_ADDR=127.0.0.1:8083` مع `PUBLIC_URL=http://localhost:5176`، وواجهة `DEV_API_PROXY=http://127.0.0.1:8083 npx vite --port 5176`. جرّب: فتح رابط عميق بلا جلسة ثم الدخول والعودة إليه (اذكر إن كان `dev-login` يمر بـ`return_to` أم لا)، وفك الربط، واختبار الاتصال ناجحاً (قاعدة من `scripts/test-db.compose.yml` باسم ومنافذ خاصة بك) وفاشلاً (متغير بيئة ناقص).
* اذكر في التقرير ما جرّبته فعلاً وما لم تستطع.
* `export CARGO_TARGET_DIR="$PWD/target"` قبل أي أمر cargo.
* ادمج نفسك حسب AGENTS.md القسم و-2، وتقرير الإغلاق في `docs/reports/web-admin-extras.md`.
