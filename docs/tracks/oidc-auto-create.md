# المسار: oidc-auto-create

| | |
| --- | --- |
| المرحلة | 2.36: إنشاء الحساب عند أول دخول بـGoogle أو أي مزود OIDC |
| الفرع | `track/oidc-auto-create` |
| الـworktree | `../mijhar-wt/oidc-auto-create` |
| يعتمد على | `main` (العقد في `PROJECT_PLAN.md` القسم 0 وهو 2.36، والقسم 6 `019`، والقسم 7 البند 10) |
| البناء | `export CARGO_TARGET_DIR="$PWD/target"` |
| المنافذ | الخادم 8321 إلى 8324، وMySQL المؤقتة 33661 إلى 33669، وVite 5361 إلى 5364 |

## اقرأ أولاً
`AGENTS.md`، والعقد أعلاه، و`crates/bi-server/src/auth/identity.rs` و`oidc.rs` و`config.rs`، و`docs/deploy/install.md` القسم 8.

## الشرائح (اختبار فاشل أولاً، وcommit لكل خطوة تعمل)
1. **المخزن:** ترحيل `019`، وحقل `joined_by_sign_in` في `User`، و`users::create_from_sign_in` (معاملة واحدة: الدور والحساب)، ودور `مشاهد` الفارغ.
2. **الإعداد:** `OIDC_AUTO_CREATE`، ورفض البدء بلا `ALLOWED_EMAIL_DOMAINS` أو بلا إعداد OIDC.
3. **قواعد الدخول:** `Admission` في `identity.rs`، والإنشاء، والسباق، والاسم. وقطع `oidc.rs` ما بعد المزود في دالة تُختبر.
4. **الواجهة:** تلميح "انضم بتسجيل الدخول" في صف الشخص.
5. **الوثائق:** `install.md` القسم 8 (مثال Google)، و`.env.example`.
6. **مراجعة أمان دفاعية** بإصلاحاتها واختباراتها.

## حدود الملفات
* `crates/bi-store/**` (الترحيل والنموذج و`users.rs` و`roles.rs` واختباراتها).
* `crates/bi-server/src/config.rs` و`auth/identity.rs` وملفاتها و`auth/oidc.rs` و`routes/admin/users.rs` و`test_support/mod.rs`، وسطر واحد في `main.rs` (سطر السجل).
* `frontend/src/features/admin/users/**` و`api/types.ts` و`i18n/ar.json` و`en.json`.
* `docs/deploy/install.md` و`.env.example` و`docs/progress.md` و`docs/reports/oidc-auto-create.md`.
* لا شيء في الأسئلة المحفوظة ولا النقل من Metabase.

## القبول
* `just check`.
* الاختبارات المسمّاة في العقد: الإنشاء مفعّلاً ومطفأ، وبريد غير موثَّق، ونطاق خارج القائمة، ومعطَّل، ولا مدير أبداً، ورفض البدء، وسباق دخولين.

## الإغلاق
`git merge main`، ثم `just check`، ثم `--ff-only` (لا push)، ثم احذف `target/`.
