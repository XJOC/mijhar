# إصدار مِجهَر 2.5.0

فوّض المالك المدير اعتماد الإصدار ونشره والتحقق من الترقية المباشرة من 2.3.2. تُنقل ملفات المنتج ووثائق التشغيل التي اجتازت المراجعة المحلية كما هي، وتبقى مواد المراجعة الخاصة خارج الإصدار. لا تغيير لإعدادات أي تثبيت أو بياناته.

## نطاق الملفات المعتمد

تُنقل التغييرات في دفعات تخص تخزين المستخدمين، وهوية المزوّد، وإعداد الخادم، وصفحة الدخول، وتعليمات التشغيل. يقتصر كل التزام على ستة ملفات على الأكثر.

- `.env.example`
- `PROJECT_PLAN.md`
- `crates/bi-server/src/auth/identity.rs`
- `crates/bi-server/src/auth/identity/auto_create_tests.rs`
- `crates/bi-server/src/auth/identity/tests.rs`
- `crates/bi-server/src/auth/mod.rs`
- `crates/bi-server/src/auth/oidc.rs`
- `crates/bi-server/src/auth/oidc/claims.rs`
- `crates/bi-server/src/auth/signin.rs`
- `crates/bi-server/src/auth/signin/tests.rs`
- `crates/bi-server/src/config.rs`
- `crates/bi-server/src/config/tests.rs`
- `crates/bi-server/src/routes/admin/sign_in_tests.rs`
- `crates/bi-server/src/test_support/mod.rs`
- `crates/bi-store/src/repos/users.rs`
- `crates/bi-store/tests/users_sessions.rs`
- `docs/deploy/backup.md`
- `docs/deploy/https.md`
- `docs/deploy/install.md`
- `frontend/src/api/types.ts`
- `frontend/src/features/auth/LoginPage.test.tsx`
- `frontend/src/features/auth/LoginPage.tsx`
- `frontend/src/i18n/ar.json`
- `frontend/src/i18n/en.json`

- `Cargo.toml` و`Cargo.lock` لرقم الحزم الأربع مع تثبيت بقية التبعيات.
- `README.md` و`README.ar.md` لملاحظات الترقية والعودة.
- `docs/tracks/release-2-5-0.md` و`docs/reports/release-2-5-0.md` للخطة والحصيلة.

## شروط التحقق

نطابق ملفات التنفيذ مع النسخة المعتمدة ونفحص التسلسل من مخطط 2.3.2 على بيانات اختبار مع الاستعادة، ثم نجري `just check` ببناء مستقل ونراجع ملفات الإصدار والوجهة قبل نشر الوسم. لا بناء محلي بنمط الإصدار ولا اتصال بقاعدة عميل. بعد النشر نتحقق من الحزمتين وصورة Docker للمعماريتين.

## ملاحظات الترقية في صفحة الإصدار

اعتمد المدير إرفاق تنبيه الترقية لدى إنشاء الإصدار، حتى يصل إلى من يسحب الصورة مباشرة. يشمل النطاق `docs/releases/v2.5.0.md` لنص التنبيه باللغتين و`.github/workflows/release.yml` لقراءة ملاحظات الوسم إن وُجدت وإبقائها مع سجل التغييرات المولّد. تبقى صلاحيات النشر والوسوم والحزم كما هي.
