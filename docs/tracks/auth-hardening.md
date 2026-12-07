# المسار: auth-hardening

| | |
| --- | --- |
| المرحلة | 2 (تقوية الدخول، من تقارير الإغلاق) |
| الفرع | `track/auth-hardening` |
| الـworktree | `../mijhar-wt/auth-hardening` |
| يعتمد على | `server-auth` و`server-admin` (مدموجان) |
| يعمل بالتوازي مع | `server-query` في `bi-server` (هو خارج `auth/`) |

## الهدف
أربع ثغرات تركتها تقارير `server-auth` و`web-shell` و`server-admin`. المرجع: القسم 3 (سطر `sha2`)، والقسم 7 البند 10 في `PROJECT_PLAN.md`، و`docs/reports/server-auth.md`.

## الملفات المسموح تعديلها
* `crates/bi-server/src/auth/**`
* `crates/bi-server/src/routes/admin/users.rs` (مسار فك الربط فقط)
* `crates/bi-store/src/repos/users.rs` و`crates/bi-store/src/repos/sessions.rs` و`crates/bi-store/tests/**`: إضافة دوال، بلا تغيير سلوك دالة موجودة
* `crates/bi-server/Cargo.toml`، و`Cargo.toml` في الجذر (سطر `sha2` فقط)، و`scripts/approved-deps.txt` (سطر `cargo sha2` فقط)
* `PROJECT_PLAN.md`: فقرة "أشكال مشتركة" في القسم 8 فقط
* `frontend/src/i18n/ar.json`: سطور `errors.<code>` لرموز جديدة فقط

لا تلمس باقي `bi-server` (مسار `server-query` يعمل فيه) ولا `bi-engine` ولا باقي `frontend`. لا migration جديد: عمود `sessions.id` يحمل الـhash كما هو.

## الشرائح (commit لكل شريحة على الأقل، والاختبار الفاشل أولاً)

### 1. معرّف الجلسة كـhash
الكوكي تحمل المعرّف العشوائي، وSQLite يخزّن SHA-256 له (نصاً سداسياً). البحث والحذف بالـhash. هكذا لا تحمل القاعدة ولا نسخها الاحتياطية جلسة صالحة.
**اختبارات:** القيمة المخزّنة ليست قيمة الكوكي، وقيمة العمود نفسها ككوكي لا تدخل، والخروج يحذف الصف.

### 2. العودة إلى الصفحة المطلوبة بعد الدخول
`GET /auth/oidc/start?return_to=<path>` يحفظ المسار في الكوكي المؤقتة، و`/callback` يحوّل إليه بعد النجاح. يُقبل فقط مسار محلي يبدأ بـ`/` واحدة؛ `//host` و`/\host` وأي رابط كامل وأي محرف تحكم يُرفض ويصير `/`. بلا `return_to` التحويل إلى `/`.
**اختبارات:** كل صيغة مرفوضة أعلاه، ومسار فيه استعلام (`/dashboards/3?from=2026-01-01`) يعود كما هو.

### 3. الاسم من المزود
عند كل دخول ناجح يُحدَّث `users.name` من claim `name` إن وُجد وتغيّر.
**اختبار:** اسم جديد عند المزود يظهر في `/auth/me`.

### 4. فك ربط OIDC من المدير
`POST /admin/users/:id/unlink` يفرّغ `oidc_issuer` و`oidc_sub` ويحذف جلسات المستخدم، حتى يربط حسابه من جديد عند دخوله التالي (القسم 7: "لا يُعاد ربطه إلا من المدير"). الشكل يُكتب في القسم 8 أولاً.
**اختبارات:** بعد الفك يدخل المستخدم بـ`sub` جديد، وجلساته القديمة لا تعمل، و`viewer` يأخذ `403`.

## شرط القبول
* `just check` يمر، و`git status --short` فارغ قبل الدمج.
* `cargo build --release -p bi-server --features dev-login` ما زال يفشل.
* ادمج نفسك حسب AGENTS.md القسم و-2، وتقرير الإغلاق في `docs/reports/auth-hardening.md`، وفيه ما يلزم الواجهة أن تغيّره (إرسال `return_to`).
