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
1. **المخزن:** ترحيل `019` (`users.joined_by_sign_in`)، وحقل `joined_by_sign_in` في `User`، و`users::create_from_sign_in` (معاملة واحدة: الدور والحساب)، ودور `مشاهد` الفارغ، ومفتاحا `signin_domains` و`signin_auto_create` في `app_settings`.
2. **قواعد الدخول:** `SignInRules` (قائمة البيئة تغلب)، والإنشاء في `identity.rs`، والسباق، والاسم والبريد، وقطع `oidc.rs` ما بعد المزود في `admit` لتُختبر.
3. **الخادم:** `GET`/`PUT /admin/sign-in`، ورمز `auto_create_needs_domains`، وسجل التغيير، و`joined_by_sign_in` في قائمة الأشخاص.
4. **الواجهة:** صفحة "الإعدادات › تسجيل الدخول" (النطاقات والمفتاح، وقائمة البيئة للقراءة وحدها)، وتلميح "انضم بتسجيل الدخول" في صف الشخص.
5. **الوثائق:** `install.md` القسم 8 (مثال Google)، و`.env.example`.
6. **مراجعة أمان دفاعية** بإصلاحاتها واختباراتها.

## القبول
* `just check`.
* الاختبارات المسمّاة في العقد: الإنشاء مفعّلاً ومطفأ، وبريد غير موثَّق، ونطاق خارج القائمة، ومعطَّل، ولا مدير أبداً، ورفض تشغيل المفتاح بلا نطاق (في الخادم والواجهة) وإعادة فحصه عند الدخول، وقائمة البيئة تغلب، وسباق دخولين.

## الإغلاق
`git merge main`، ثم `just check`، ثم `--ff-only` (لا push)، ثم احذف `target/`.
