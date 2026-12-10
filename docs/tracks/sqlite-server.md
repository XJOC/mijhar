# المسار: sqlite-server

| | |
| --- | --- |
| المرحلة | 2.34: قواعد SQLite، الخادم والواجهة والوثائق |
| الفرع | `track/sqlite-server` |
| الـworktree | `../mijhar-wt/sqlite-server` |
| يعتمد على | `main` بعد دمج `sqlite-engine` |
| البناء | `export CARGO_TARGET_DIR="$PWD/target"` |
| المنافذ | الخادم 8302، والواجهة (Vite) 5341، وMySQL المؤقتة 33645 إن لزمت |

## اقرأ أولاً
`AGENTS.md`، و`docs/parallel-streams.md`. العقد: `PROJECT_PLAN.md` القسم 0 (2.34) والقسم 8 (سطرا `kind` و`db_name` في `Project`). و`docs/reports/sqlite-engine.md`. والنموذج: `docs/reports/engine-postgres.md` (الشريحة 7 وملف `ProjectForm.tsx`).

## الهدف
مدير يضيف قاعدة نوعها SQLite من الشاشة (متغير بيئة يحمل `sqlite:///مسار.db`)، ثم يعمل عليها كل ما يعمل على MySQL عدا المنشئ: بطاقات وفلاتر وقوائم قيم وتصدير CSV وExcel ومستعرض وصفوف النقر وتنبيهات ورابط عام. والتوثيق في `docs/deploy/install.md` بقسم جديد.

## الشرائح (اختبار فاشل أولاً، وcommit لكل خطوة تعمل)
1. **التحقق في الخادم** (`routes/admin/projects.rs`): `sqlite` يقبل `env_url_key` وحده (`connection` غير null: `422 invalid_input`، كـ`postgres`)، و`db_name` فيه `main` وإلا `422 invalid_input`. اختبارات القبول والرفض، وأن `oracle` و`SQLite` بحروف كبيرة ما زالا `422 source_kind_unsupported`. اختبار زر "اختبار الاتصال" (`project_connection_tests.rs`): ملف سليم نجح، ومتغير غير مضبوط، وملف غير موجود، ومجلد، كلها بأخطاء عامة لا تذكر المسار ولا اسم المتغير.
2. **من البداية إلى النهاية بملف حقيقي** (اختبارات خادم بملف SQLite مؤقت عبر `tempfile`، بلا Docker): تشغيل بطاقة بفلتر رقمي ونصي وتاريخ وقائمة وكتلة اختيارية؛ قائمة قيم فلتر من استعلام (`values_query`)؛ تصدير CSV وExcel؛ صفحة من المستعرض وبحث وقفز وتصدير؛ صفوف النقر (`rows_sql`)؛ فحص تنبيه يقرأ القيمة؛ تشغيل من الرابط العام. وأن بطاقة منشئ (`builder`) على قاعدة SQLite تُرفض بـ`source_kind_unsupported` كالمعتاد لـPostgreSQL (`routes/build.rs`).
3. **الرفض يصل المستخدم:** استعلام فيه `ATTACH` أو `PRAGMA` أو `sqlite_master` يُحفظ ويُشغَّل ويعود `422` برمز الحارس نفسه وسجل الاستعلامات يكتبه `blocked`؛ ولا يتغير الملف (قبل التشغيل وبعده: الحجم والتجزئة وغياب ملفات جديدة بجانبه).
4. **الواجهة** (`frontend/src/features/admin/projects/`): خيار "SQLite" في `KINDS`، وطريقة الاتصال متغير بيئة وحده كـPostgreSQL، وحقل `db_name` لا يُعرض ويُرسل `main` (ويُعاد إلى القيمة الأصلية عند تبديل النوع)، وتلميح المتغير يذكر الشكل `sqlite:///مسار/مطلق.db`، ونص "غير متاح للحقول" عام لا يقول PostgreSQL. مفاتيح `ar.json` و`en.json` معاً. اختبارات `ProjectForm.test.tsx`: يظهر الخيار، ولا حقل اسم قاعدة، والجسم المرسل `kind: "sqlite"` و`db_name: "main"` و`connection: null`. صفحة القواعد تعرض "SQLite" (موجودة في `dataModel.ts`). والمحرر يخفي المنشئ لقاعدة SQLite كـPostgreSQL (اختبار في `WidgetEditorPage.test.tsx`).
5. **الوثائق:** قسم جديد في آخر `docs/deploy/install.md` (`## 11. SQLite databases`) لا يمس غيره، فمسار `install-easy` يعدّل أقسامه الأخرى: الرابط `sqlite:///data/sales.db`، ومسار مطلق، وتركيب الملف للقراءة فقط في Docker (`-v /path/sales.db:/data/sales.db:ro`)، وقاعدة WAL (يُركَّب مجلدها، أو تُنسخ بعد `wal_checkpoint(TRUNCATE)` و`journal_mode = DELETE`)، وأن `db_name` هو `main`، وأن المنشئ للـMySQL، وما يرفضه الحارس بجملة، وحد الذاكرة 128 MB للقيمة، وخيط لكل اتصال.

## الملفات المسموح تعديلها
* `crates/bi-server/src/routes/admin/projects.rs` و`project_connection_tests.rs`، واختبارات `crates/bi-server` الجديدة (`tests/sqlite_*.rs`)، وما تحتاجه `test_support` من مساعد لإنشاء ملف SQLite مؤقت.
* `frontend/src/features/admin/projects/**`، و`frontend/src/features/editor/WidgetEditorPage.test.tsx`، و`frontend/src/i18n/ar.json` و`en.json` (مفاتيح `projects.*` الجديدة وحدها).
* `docs/deploy/install.md` (قسم جديد في آخره)، و`docs/reports/sqlite-server.md`، وسطر في `docs/progress.md`.

**الممنوع:** لا تعدّل `crates/bi-engine` (إن وجدت فيه عيباً فاكتبه في التقرير)، ولا `config.rs` ولا بقية `install.md` ولا README (مسار التثبيت)، ولا `tokens.css` ولا الشريط الجانبي (مسار حجم الواجهة)، ولا الأسئلة المحفوظة (`016`). لا مكتبة جديدة.

## القبول
* `just check` كاملاً.
* `just test-db` بـ`MYSQL_PORT=33645 MARIADB_PORT=33646 POSTGRES_PORT=33647 COMPOSE_PROJECT_NAME=mijhar-sqlite-server`: لأن التحقق من النوع في الخادم مشترك.
* `just mem` (يمس مسار الاستعلام في الخادم) بـ`PORT=8302`: مرة بـMySQL ومرة بـ`MEM_KIND=sqlite` (سكربتات المسار السابق)، والرقمان في التقرير.
* **مراجعة أمان دفاعية لكل ما غُيّر في المسارين** (الحارس، والجلسة، والأخطاء، والسجل، والتصدير، والصلاحيات). في تقريرها: ما فُحص، وما وُجد، وما أُصلح باختبار، وما بقي. ما كان من الحارس أو الجلسة يُصلح في ملف المحرك بـcommit في هذا المسار، ويُذكر في التقرير أنه خارج الحدود بإذن هذه الفقرة. وفحص أن لا نص استعلام ولا مسار ملف ولا رابط في سجل ولا رد خطأ.

## الإغلاق
`git merge main`، ثم `just check`، ثم `--ff-only` (لا push)، ثم احذف `target/` وحاوياتك وأوقف خوادمك. التقرير بالعربية في `docs/reports/sqlite-server.md`.
