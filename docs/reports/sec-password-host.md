# تقرير: sec-password-host

المسار: `track/sec-password-host` (الخطة 2.27، المشكلة 1 في `docs/reports/security-review.md`).

## ما تغيّر
* `crates/bi-server/src/routes/admin/projects.rs`: في `update` يُقرأ الصف المحفوظ بـ`projects::get` (استعلام واحد، كان `update` يقرأ الصف أصلاً بعده) وتفحصه الدالة الجديدة `refuse_stored_password_for_new_address`: `host` أو `port` أو `user` مختلف (مقارنة نصية) مع `password: null` ومشروع له كلمة محفوظة يعطي `422 invalid_input` قبل أي كتابة وقبل `forget_project`. بلا رمز خطأ جديد.
* `crates/bi-server/src/routes/admin/project_address_tests.rs` (جديد): اختبار لكل من `host` و`port` و`user` (422 والصف لم يتغير)، واختبار أن عنواناً جديداً مع كلمة جديدة يُحفظ، واختبار أن عنواناً جديداً لمشروع بلا كلمة محفوظة حرّ.
* `crates/bi-server/src/routes/admin/project_connection_tests.rs`: تعديل اختبار `null` ليتحقق أن الاسم و`db_name` والحدود تُبقي الكلمة (200 والنص المشفّر نفسه)، و`saved` و`error` صارتا `pub(super)` ليستعملهما الملف الجديد.
* `crates/bi-server/src/routes/admin/mod.rs`: سطر `mod project_address_tests;`. خرجتُ بهذين الملفين عن قائمة الملفات المسموحة لأن `check-rules` يمنع ملفاً فوق 350 سطراً، وكان ملف الاختبارات سيصير 397، فوضعت الاختبارات الجديدة في ملف مستقل.
* `frontend/src/features/admin/projects/projectInput.ts`: الدالة `passwordRequired` (تقارن ما سيُرسل: `host` و`user` بعد `trim`، والمنفذ رقماً) و`parseProjectForm` يأخذ العنوان المحفوظ ويرفض كلمة فارغة عند تغيّره.
* `frontend/src/features/admin/projects/ProjectForm.tsx` و`ConnectionFields.tsx`: تمرير العنوان المحفوظ (من `initial` حين يكون للمشروع كلمة)، وحين تلزم الكلمة تظهر جملة العقد تحت الحقل ويزول نص "محفوظة. اكتب لاستبدالها".
* `frontend/src/features/admin/projects/projectInput.test.ts` و`ProjectForm.test.tsx`: اختبارات `passwordRequired` (تغيّر كل حقل، `trim`، بلا كلمة محفوظة، طريقة البيئة) ورفض الإرسال وقبوله، واختبار أن الجملة لا تظهر والعنوان كما هو محفوظ.
* `frontend/src/i18n/ar.json` و`en.json`: المفتاح `projects.password_new_address`.
* `Cargo.lock`: `serde` و`serde_core` و`serde_derive` من 1.0.229 (مسحوبة) إلى 1.0.230.
* `SECURITY.md`: سطر 1.0.x صار "Security fixes until three months after 2.0.0 is released".
* `docs/reports/sec-password-host.md`: هذا التقرير.

## الاختبار قبل الإصلاح وبعده
* قبل: `a_new_address_without_a_new_password_is_refused_and_changes_nothing` فشل: `assertion left == right failed: invalid_input  left: 200  right: 422` (الطلب نجح وبقيت الكلمة). الاختباران الآخران (كلمة جديدة، ومشروع بلا كلمة) والاختبار المعدّل نجحوا قبله لأنهم يصفون السلوك الذي لا يتغير.
* بعد: كل اختبارات `bi-server` للمشاريع تنجح (68). وفي الواجهة فشلت 4 اختبارات `vitest` قبل الإصلاح (الدالة غير موجودة) ونجحت كلها بعده (32 في مجلد المشاريع).

## serde
قبل: 1.0.229 للثلاثة (`cargo deny check advisories` يعطي تحذيري `yanked` لـ`serde` و`serde_core`). بعد: 1.0.230 للثلاثة، و`cargo deny check advisories` يقول `advisories ok` بلا أي `yanked`.

## هل المشكلة في 1.0.x؟
لا. في `v1.0.2` لا يوجد `db_host` ولا `db_password` في `crates` (`git grep` فارغ): المشروع يتصل بـ`env_url_key` فقط، وحقول الاتصال من الشاشة جاءت في الخطة 2.22. فلا إصدار 1.0.x يحتاج إصلاحاً لهذه المشكلة.

## الفحوص
بعد آخر `git merge main` (كان "Already up to date"): `just check` كاملاً نجح (`check-rules` واختبارها الذاتي، و`cargo fmt` و`clippy` و`cargo test --workspace`، و`typecheck` و`lint` و`vitest` و`build`). لم يُشغَّل `just mem` (لا يمس مسار الاستعلام) ولا اختبارات `live-db` (لا قاعدة حية).

## افتراضات
* الرفض يسبقه التحقق من الحقول (`validate`) ثم قراءة الصف، فمشروع غير موجود يبقى `404` كما كان، وطلب غير صالح يبقى `422`.
* لا يُفحص سقوط الـpool بالاختبار مباشرة: الرفض يحدث قبل استدعاء `forget_project` في الكود نفسه.
