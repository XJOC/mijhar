# المسار: sec-password-host

| | |
| --- | --- |
| المرحلة | الإصدار الثاني، إصلاحات مراجعة الأمان، الأول من خمسة (الخطة 2.27) |
| الفرع | `track/sec-password-host` |
| الـworktree | `../mijhar-wt/sec-password-host` |
| يعتمد على | `main` بعد دمج الخطة 2.27 |
| بعده | `sec-pg-functions` (لا يبدأ قبل دمج هذا) |

## الهدف
بعد هذا المسار لا تذهب كلمة مرور قاعدة المشروع المحفوظة إلى عنوان غير الذي أُدخلت له: تعديل المشروع بعنوان أو منفذ أو مستخدم جديد يطلب الكلمة من جديد.

**العقد:** `PROJECT_PLAN.md` القسم 8، فقرة "قاعدة المشروع من الشاشة"، البند "الكلمة لا تذهب إلا إلى حيث أُدخلت (الخطة 2.27)". والمشكلة 1 في `docs/reports/security-review.md`. لا تغيّر العقد.

## الشرائح (اختبار فاشل أولاً في كل واحدة)
1. **الاختبار الفاشل أولاً:** في `crates/bi-server/src/routes/admin/project_connection_tests.rs`، عدّل `a_null_password_keeps_the_stored_one_and_the_other_method_drops_it` ليتوقع `422 invalid_input` حين يتغير `host` مع `password: null`، وأن الصف لم يتغير. أضف اختباراً لكل من `port` و`user`، واختباراً أن تغيير الاسم أو `db_name` أو الحدود مع `password: null` يبقي الكلمة (`200` والنص المشفّر نفسه)، واختباراً أن تغيير `host` مع كلمة جديدة يعمل. شغّلها وسجّل في التقرير أنها فشلت قبل الإصلاح.
2. **الإصلاح في الخادم:** المقارنة بالصف المحفوظ في مكان واحد، حيث يُقرأ المشروع قبل التحديث في `crates/bi-server/src/routes/admin/projects.rs`. بلا رمز خطأ جديد. الرفض قبل أي كتابة وقبل إسقاط الـpool.
3. **الواجهة:** `frontend/src/features/admin/projects/` (`ProjectForm.tsx` و`projectInput.ts` واختباراتهما): حين يختلف `host` أو `port` أو `user` عن المحفوظ وللمشروع كلمة، حقل الكلمة إلزامي وتحته الجملة المكتوبة في العقد. المفتاح الجديد في `ar.json` و`en.json` معاً. اختبار `vitest` للدالة التي تقرر أن الكلمة لازمة.
4. **ما طلبه المدير في هذا المسار:**
   * `cargo update -p serde -p serde_core -p serde_derive` لإزالة النسخ المسحوبة، ثم `cargo deny check advisories` بلا تحذير `yanked`. سطر في التقرير بالنسخ قبل وبعد.
   * `SECURITY.md`: سطر 1.0.x يصير "Security fixes until three months after 2.0.0 is released".

## الأداء
* لا استعلام إضافي: الصف المحفوظ يُقرأ أصلاً قبل التحديث (تحقق، وإن لم يكن يُقرأ فاقرأه بالاستعلام الموجود `projects::get` مرة واحدة).
* لا يمس مسار الاستعلام، فلا `just mem`.

## الملفات المسموح تعديلها
* `crates/bi-server/src/routes/admin/projects.rs` و`project_connection_tests.rs`، و`crates/bi-store/src/repos/projects.rs` إن لزم.
* `frontend/src/features/admin/projects/**`، و`frontend/src/i18n/ar.json` و`en.json` (مفتاح الجملة وحده).
* `Cargo.lock` (تحديث `serde` وحده)، و`SECURITY.md` (سطر 1.0.x).
* `docs/reports/sec-password-host.md`.

**الممنوع:** لا تغيير في العقد ولا في ملفات خارج القائمة. إن تعارض ملف الواجهة مع مسارات التنقل (نقل `/admin` إلى `/settings`) فاحفظ سطور الطرفين عند `git merge main`. لا تقرأ `target/metabase-export` في مجلد `main`.

## الفحوص
* `export CARGO_TARGET_DIR="$PWD/target"`، و`just check` كاملاً.
* لا قاعدة حية لازمة. إن احتجت MySQL: `MYSQL_PORT=33531 MARIADB_PORT=33532 COMPOSE_PROJECT_NAME=mijhar-sec-password-host`. الخادم إن شغّلته على 8201، والواجهة على 5241. لا تلمس 8080.

## الإغلاق
التقرير بالعربية في `docs/reports/sec-password-host.md`: ما تغيّر ملفاً ملفاً، ونتيجة الاختبار قبل الإصلاح وبعده، ونتيجة كل فحص، و**سطر: هل المشكلة في 1.0.x** (تحقق بـ`git show v1.0.2:` على الملفات المعنية). ثم `git merge main`، ثم `just check`. **لا تنفّذ `--ff-only`:** المراجع يراجع الفرع ثم يدمجه.
