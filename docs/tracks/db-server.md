# المسار: db-server

| | |
| --- | --- |
| المرحلة | الإصدار الثاني، سهولة التثبيت: قاعدة المشروع من شاشة الإدارة، الخادم (الخطة 2.22) |
| الفرع | `track/db-server` |
| الـworktree | `../mijhar-wt/db-server` |
| يعتمد على | `main` بعد commit الخطة 2.22 |
| يعمل بالتوازي مع | `db-web` (الواجهة)، و`engine-postgres` (يعدّل `source.rs` و`query/**` و`routes/admin/projects*` أيضاً) |

## الهدف
اليوم يُربط المشروع بقاعدته بمتغير بيئة وإعادة تشغيل. بعد هذا المسار يقبل الخادم العنوان والمنفذ والمستخدم وكلمة المرور من شاشة الإدارة، والكلمة مشفّرة بمفتاح `SECRET_KEY` من البيئة. `env_url_key` يبقى طريقة ثانية.

**العقد:** `PROJECT_PLAN.md` القسم 6 (`006_project_connection.sql` وما بعده)، والقسم 8 شكل Project وفقرة "قاعدة المشروع من الشاشة (الخطة 2.22)" ورموز `503`، والقسم 3 سطر "كلمات المرور والأسرار". لا تغيّر العقد. إن وجدت فيه ما لا يعمل، توقف واكتب السبب في التقرير.

**الأمان أهم ما في المسار.** كلمة مرور القاعدة لا تخرج في أي رد ولا سجل ولا رسالة خطأ ولا ملف. الشريحة 5 تثبت ذلك باختبارات، ولا يُدمج المسار بدونها.

## الشرائح (اختبار فاشل أولاً في كل واحدة)
1. **الترحيل والمستودع:** `006_project_connection.sql` كما في العقد، مع نقل `sqlite_sequence`. اختبار الترحيل المكتوب في العقد (قاعدة على 005 بصفوف في كل الجداول المرتبطة بالمشاريع). `bi-store`: نموذج المشروع ومدخله يحملان الاتصال (`db_host` و`db_port` و`db_user` و`db_password_enc` بايتات)، و`Debug` لا يطبع البايتات. لا تشفير في `bi-store`.
2. **المفتاح والتشفير:** وحدة واحدة في `bi-server` (مثل `src/secret.rs`) هي المكان الوحيد الذي يستعمل `chacha20poly1305`: نوع المفتاح (`Debug` لا يطبعه)، وتشفير بـnonce عشوائي من `getrandom` يُكتب قبل النص، وفك يفشل بخطأ لا يحمل تفاصيل. `SECRET_KEY` يُقرأ في `config.rs`: 64 حرفاً hex يُفك بدالة صغيرة بلا مكتبة، وصيغة خاطئة تمنع الإقلاع برسالة تذكر الاسم لا القيمة. المكتبة: سطر `chacha20poly1305` في `[workspace.dependencies]` بأقل ميزات تلزم، وسطره في `scripts/approved-deps.txt`.
3. **المحرك:** `ProjectSource` يحمل طريقة الاتصال بدل `env_url_key` (`enum` بحالتين: اسم متغير، أو حقول وكلمة اختيارية). نوع الكلمة `Debug` لا يطبعها ولا `Serialize`. `open()` في `source.rs` يبني `MySqlConnectOptions` من الحقول مباشرة (`host` و`port` و`username` و`password` و`database(db_name)`)، لا من رابط نصي، وبقية الإعداد كما هو اليوم. كلمة غائبة: `SourceNotConfigured`.
4. **الخادم:** `project_source` في `query/mod.rs` يفك الكلمة (المكان الوحيد)، ويرد `secret_key_missing` أو `secret_key_mismatch` (سطر `warn` بـ`project_id` وحده). `/admin/projects`: شكل Project الجديد، وقواعد `connection` و`password: null` والطريقة الواحدة و`postgres`، و`503 secret_key_missing` قبل أي كتابة. `forget_project` بعد كل `PUT` و`DELETE` ناجحين كما اليوم، واختبار أن الطلب بعد تغيير الكلمة وحدها يفتح pool جديداً. الرمزان الجديدان في مكان بناء الأخطاء الوحيد، وسطرا ترجمتهما `errors.secret_key_missing` و`errors.secret_key_mismatch` في `ar.json` و`en.json` (AGENTS.md و-4). حدّث أنواع Project في `frontend/src/api/types.ts` بما يكفي ليبقى typecheck ناجحاً، ولا تلمس غيرها في الواجهة.
5. **اختبار الأمان:** البنود الأربعة في فقرة "اختبار الأمان" في العقد، بكلمة مميزة واحدة:
   * الردود: جسم كل رد من `POST` و`PUT` و`GET /admin/projects` و`test` و`run` الفاشل لا يحوي الكلمة ولا مفتاح `password`.
   * السجل: مشترك `tracing-subscriber` بمستوى `trace` لكل الأهداف يكتب في مخزن، أثناء الحفظ واختبار اتصال إلى `127.0.0.1:1`، ثم البحث فيه عن الكلمة وعن المفتاح.
   * الملفات: بايتات ملف SQLite (مع `-wal`) وملف `backup::write` لا تحوي الكلمة.
   * `Debug`: لـ`Project` و`ProjectSource` و`Config`، لا كلمة ولا مفتاح ولا نص مشفّر.
   * التشفير مرتين بنصين مختلفين، وفك بمفتاح آخر يفشل.
   * على MySQL حقيقي (`just test-db`): مشروع من الحقول يتصل بكلمة صحيحة، وبكلمة خاطئة يرد `source_unavailable` والسجل الملتقط بلا الكلمة. استعمل كلمة فيها `@` و`/` و`:`.
6. **الوثيقة والذاكرة:** سطر `SECRET_KEY` في جدول المتغيرات في `docs/deploy/install.md`: كيف يُولَّد (`openssl rand -hex 32`)، وأنه لا يُحفظ مع النسخة الاحتياطية، وأن تغييره يعني إعادة إدخال كلمات المرور. ثم `just mem` بمشروع متصل من الحقول.

## الأداء
* لا استعلام SQLite إضافي: الأعمدة في صف المشروع الذي يُقرأ اليوم.
* فك التشفير لكل طلب تشغيل، على أقل من 300 بايت، بلا كاش جديد. المفتاح 32 بايت في `AppState`.
* لا `clone()` للكلمة إلا ما يلزم بناء `ProjectSource`.
* `just mem` قبل الإغلاق (AGENTS.md هـ-4). سجّل RSS قبل وبعد.

## الملفات المسموح تعديلها
* `crates/bi-store/migrations/006_project_connection.sql` (جديد)، و`crates/bi-store/src/**`.
* `crates/bi-engine/src/source.rs` و`crates/bi-engine/src/mysql/session.rs` إن لزم، واختباراتهما.
* `crates/bi-server/src/**` (ما يلزم: `secret.rs` الجديد، و`config.rs`، و`state.rs`، و`main.rs`، و`error.rs`، و`query/**`، و`routes/admin/projects.rs`، و`test_support.rs`، و`rbac.rs` في الاختبارات) و`crates/bi-server/Cargo.toml` و`crates/bi-server/tests/**`.
* `tools/metabase-import/**`: ما يلزم فقط ليبني بعد تغيّر نموذج المشروع، بلا سلوك جديد.
* `Cargo.toml` في الجذر (سطر `chacha20poly1305` فقط) و`Cargo.lock`، و`scripts/approved-deps.txt` (سطر واحد).
* `frontend/src/i18n/ar.json` و`frontend/src/i18n/en.json`: سطرا `errors.<code>` فقط.
* `frontend/src/api/types.ts`: أنواع Project فقط.
* `docs/deploy/install.md`: سطر `SECRET_KEY` فقط.
* `docs/reports/db-server.md`.

**الممنوع:** لا تلمس شاشات الواجهة (مسار `db-web`). لا مكتبة غير `chacha20poly1305`. لا تقرأ `target/metabase-export` في مجلد `main`.

## التعارض المتوقع
`engine-postgres` يعدّل `source.rs` و`query/**` و`routes/admin/projects.rs`. عند `git merge main` احفظ سطور الطرفين: فرع `postgres` في `open()` يبقى على `env_url_key` وحده، والحقول ترد `invalid_input` له كما في العقد.

## الفحوص
* `export CARGO_TARGET_DIR="$PWD/target"`، و`just check` كاملاً.
* `just test-db` بـ`MYSQL_PORT=33501 MARIADB_PORT=33502 COMPOSE_PROJECT_NAME=mijhar-db-server`.
* `just mem` بـ`PORT=8161` وMySQL مؤقتة على 33503 (حاوية `mijhar-db-mem-mysql`). يُحذف `target/release` والحاويات بعده.
* لا تلمس الخادم على 8080.

## الإغلاق
كما في `AGENTS.md` البند و: التقرير بالعربية في `docs/reports/db-server.md`، ثم `git merge main`، ثم `just check`، ثم `--ff-only`، ثم حذف `target/` وحاوياتك.
