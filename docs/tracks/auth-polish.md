# المسار: auth-polish

| | |
| --- | --- |
| المرحلة | 2 (ما تركه تقرير `web-admin-extras` للخادم) |
| الفرع | `track/auth-polish` |
| الـworktree | `../mijhar-wt/auth-polish` |
| يعتمد على | `auth-hardening` و`web-admin-extras` (مدموجان) |
| يعمل بالتوازي مع | `backup` (في `cli.rs` و`main.rs` و`backup.rs`) ومسارات الواجهة |

## الهدف
ثلاث ثغرات صغيرة في الدخول ظهرت عند تجربة الواجهة. المرجع: فقرة "افتراضات وأسئلة مفتوحة" في `docs/reports/web-admin-extras.md`، و`docs/reports/auth-hardening.md`، والقسم 7 البند 10 والقسم 8 في `PROJECT_PLAN.md`.

## الملفات المسموح تعديلها
* `crates/bi-server/src/auth/**`
* `crates/bi-server/src/routes/admin/users.rs`: حقل `is_linked` فقط
* `PROJECT_PLAN.md`: فقرة "أشكال مشتركة" في القسم 8 فقط
* `frontend/src/api/types.ts`: سطر `is_linked` في `User` فقط

لا تلمس باقي `bi-server` ولا `bi-store` (إن نقصت دالة فاكتبها في التقرير) ولا `bi-engine` ولا باقي `frontend`. لا مكتبة جديدة ولا رموز خطأ جديدة.

## الشرائح (commit لكل شريحة على الأقل، والاختبار الفاشل أولاً)

### 1. `dev-login` يحترم `return_to`
`GET /auth/dev-login?email=…&return_to=<path>` يحوّل إلى المسار بعد المرور بـ`safe_return_to` نفسها. بلا المعامل أو بمسار مرفوض: `/`.
**اختبارات:** مسار محلي باستعلام يعود كما هو، و`//host` يصير `/`.

### 2. الدخول الفاشل لا يُسقط `return_to`
حين يفشل `/callback` أو `/start` ويحوّل إلى `/login?error=<code>`، يُضاف `&return_to=<المسار>` إن كان في الطلب أو في الكوكي المؤقتة مسار مقبول، حتى تعود إعادة المحاولة إلى الصفحة المطلوبة. المسار يُرمَّز، ولا يُضاف مسار مرفوض.
**اختبارات:** خطأ state مع مسار محفوظ، وخطأ بلا مسار (الرابط كما كان).

### 3. `is_linked` في المستخدم
`GET /admin/users` (وردود `POST` و`PUT`) تضيف `is_linked: bool`: هل للمستخدم `oidc_sub`. لا يُرسل `sub` ولا `issuer` نفسهما. الشكل في القسم 8 أولاً، وسطر النوع في `api/types.ts`. الواجهة تستعمله في مسار لاحق.
**اختبارات:** مستخدم مربوط وغير مربوط، وبعد `unlink` يصير `false`.

## شرط القبول
* `just check` يمر (شغّل `cd frontend && npm ci` مرة واحدة قبله)، و`git status --short` فارغ قبل الدمج.
* `cargo build --release -p bi-server --features dev-login` ما زال يفشل.
* `export CARGO_TARGET_DIR="$PWD/target"` قبل أي أمر cargo.
* ادمج نفسك حسب AGENTS.md القسم و-2، وتقرير الإغلاق في `docs/reports/auth-polish.md`.
