# المسار: sqlite-engine

| | |
| --- | --- |
| المرحلة | 2.34: قواعد SQLite، المحرك |
| الفرع | `track/sqlite-engine` |
| الـworktree | `../mijhar-wt/sqlite-engine` |
| يعتمد على | `main` وفيه عقد 2.34 |
| البناء | `export CARGO_TARGET_DIR="$PWD/target"` |
| المنافذ | `just test-db`: 33641 و33642 و33643، و`just mem`: MySQL مؤقتة 33644، والخادم 8301 |
| بعده | `sqlite-server` |

## اقرأ أولاً
`AGENTS.md`، و`docs/parallel-streams.md`. العقد: `PROJECT_PLAN.md` القسم 0 (2.34)، والقسم 7 البند 2 والبند 6 (فقرتا SQLite)، والقسم 10 بند SQLite. والنموذج الذي يُحتذى: `docs/tracks/engine-postgres.md` و`docs/reports/engine-postgres.md` و`docs/tracks/sec-pg-functions.md`.

## الهدف
مشروع نوعه `sqlite` يعمل في المحرك كمشروع PostgreSQL: استعلام وفلاتر وتصدير ومستعرض جداول، بالحارس والحدود والكاش نفسها، وبملف يُفتح للقراءة فقط ولا يُنشأ. الخادم والواجهة في `sqlite-server`، فلا تلمسهما هنا.

## الشرائح (اختبار فاشل أولاً في كل واحدة، وcommit لكل خطوة تعمل)
1. **التصميم قبل الكود:** في أول التقرير جدول: أين يتفرع السلوك بحسب النوع اليوم (`source.rs` و`template.rs` و`guard.rs` و`dialect.rs` و`explorer.rs` و`drill.rs` ومجلدا `mysql/` و`postgres/`)، وأين ستضيف الفرع. `match` على `SourceKind` في مكان واحد لكل مسؤولية، بلا trait لتطبيقين.
2. **القالب:** `template.rs` على 340 من 350 سطراً، فتنقل الماسح (`quoted_end` و`comment_end` و`skip_*` و`dollar_quote_end`) إلى `template/lex.rs` دون تغيير سلوكه (اختبارات القالب القائمة تمر كما هي)، ثم تستبدل وسيط `postgres: bool` بـ`SourceKind`. قواعد SQLite: العلامة `?`، والنص بـ`'` بلا هروب، و`"` وbacktick أسماء، و`--` تعليق ولو لم تتبعه مسافة وينتهي عند `\n` وحده، و`/* */` لا يتداخل ولا يحتاج إغلاقاً، و`#` ليس تعليقاً، و`[[ ]]` كتلة اختيارية لا اسماً بين قوسين. اختبار لكل قاعدة.
3. **الجلسة:** `sqlite/session.rs`. من الرابط `sqlite:///مسار/مطلق.db` يُؤخذ المسار حرفياً (`SqliteConnectOptions::new().filename`)، فلا فك ترميز `%` ولا خيارات. `read_only(true)` ولا `create_if_missing`، و`statement_cache_capacity(16)`، و`disable_statement_logging`، و`busy_timeout` بمهلة المشروع، و`row_buffer_size(16)` (قيس: 2 أبطأ بثلاثة أضعاف). عند الاتصال: `query_only = ON` و`trusted_schema = OFF` و`cache_size = -1024` و`temp_store = MEMORY` و`hard_heap_limit = 134217728`. قبل أخذ اتصال: `metadata` على المسار، فغير الملف العادي (مجلد أو جهاز أو أنبوب) `source_not_configured`، وغير الموجود `source_unavailable`. الرابط الخطأ (نسبي أو بلا `sqlite://` أو فيه NUL) `source_not_configured` بلا نص الرابط في الرسالة أو السجل.
4. **القراءة:** `sqlite/read.rs` بالبنية نفسها (`prepare` ثم `fetch` صفاً صفاً إلى `Writer`، بلا `fetch_all`). قبل كل قراءة `lock_handle().await?.set_progress_handler(1000, ...)` بموعد التشغيل، فيقطع SQLite الاستعلام نفسه، ويُحوَّل `SQLITE_INTERRUPT` (الرمز 9) إلى `QueryTimeout`. بعد القراءة يُزال المعالج. اتصال لم تنتهِ قراءته يُغلق ولا يعود إلى الـpool كما في المحركين الآخرين. الربط: `Text` و`Int` و`Float`، وتاريخ الفلتر نصاً `YYYY-MM-DD`.
5. **الأنواع:** `sqlite/types.rs`، بطريقة التخزين ثم النوع المعلن للعمود (القسم 0، 2.34). اختبار صريح: INTEGER (حدا i64) وREAL (و`Inf`) وTEXT (عربي وUTF-8 غير صالح) وBLOB (hex) وNULL، وتواريخ مخزّنة نصاً (`DATE` و`DATETIME` و`TIMESTAMP` بمسافة وبـ`T` وبكسور وبنص غير تاريخ يبقى نصاً)، وقيمة منطقية 0/1 (`BOOLEAN` و`BOOL`، و`tinyint(1)` يبقى رقماً)، وعمود بلا نوع معلن، وعمود حسابي (`SELECT 1+1`).
6. **الكتالوج:** `sqlite/catalog.rs` من `sqlite_schema` و`pragma_table_info` و`pragma_foreign_key_list`، بحدود `MAX_TABLES` و`MAX_COLUMNS` و`MAX_RELATIONS` كالمحركين الآخرين، وبلا جداول `sqlite_*`، و`approx_rows` = `None`، والمفتاح الأساسي من `pk`، وعمود `nullable` من `notnull`. views كجداول.
7. **الحارس:** `sqlite/dialect.rs` بـ`SQLiteDialect`، وفروع `match` في `guard.rs` و`guard/lexical.rs` (بايت NUL: `sql_unsupported`). قواعد القسم 7 البند 6 كلها، ولكل رفض اختبار يمرر الشكل العادي وبحروف كبيرة وبين `"` و`[` و`` ` `` و`'` (اسم جدول بين `'`)، ومؤهلاً بـ`main.` و`temp.`، وفي `FROM` كدالة جدول، وداخل CTE وsubquery وUNION. **اختبار حي** يثبت لماذا الحارس هو الحاجز: ملف ثانٍ فيه جدول يُفتح بـ`ATTACH` على اتصال المحرك نفسه (بدون الحارس) فيقرأه، ثم الحارس يرفض الاستعلام نفسه فلا يصل. واختبار لا يرفض ما هو صحيح: `json_each` و`strftime` و`datetime` و`printf` و`LIKE ... ESCAPE` و`GLOB` و`WITH RECURSIVE` و`main.t` و`"t"."c"`.
8. **المستعرض والنقر:** `dialect.rs` (الاقتباس `"` والعلامة `?`)، و`explorer.rs` (`LIKE ? ESCAPE '!'` والمساواة `"col" = ?`)، و`drill.rs` (`CAST(... AS TEXT) = ?`). اختبار حي: فرز، وبحث بـ`%` و`_` و`!`، وقفز على مفتاح أجنبي رقمي ونصي، وتصدير مقطوع بـ`max_rows`.
9. **حدود الذاكرة:** اختبار أن `hard_heap_limit` يعمل في SQLite المضمّن (`hex(zeroblob(100000000))` و`printf` بعرض ضخم والـCTE المتضاعف تفشل بـ`query_failed` والعملية تعيش)، وأن قيمة صغيرة تمر بعدها على الاتصال نفسه، وأن فرزاً أكبر من الحد يفشل ولا يترك ملفات مؤقتة، وقياس 100,000 صف مع `row_buffer_size` 2 و8 و16 و50 في التقرير.
10. **السكربتات:** `MEM_KIND=sqlite` في `scripts/mem-load.sh` و`mem-check.sh`، و`scripts/mem-seed.sqlite.sql` (جدول `big` نفسه بـ200,000 صف)، بأقل تغيير. `MEM_DB_URL=sqlite:///.../memdb.db` و`MEM_DB_NAME=main`.

## الملفات المسموح تعديلها
* `crates/bi-engine/**`، واختباراته (`tests/sqlite_*.rs`)، و`crates/bi-engine/Cargo.toml` (لا ميزة جديدة: `sqlite` يأتي من سطر `sqlx` في الـworkspace).
* `scripts/mem-load.sh` و`scripts/mem-check.sh` و`scripts/mem-seed.sqlite.sql`.
* `docs/reports/sqlite-engine.md`، وسطر في `docs/progress.md`.

* استثناء بإذن: سطرا اختبار في `crates/bi-server/src/routes/admin/projects.rs` و`routes/search/database_tests.rs` كانا يعدّان `sqlite` نوعاً غير مقروء، فصارا يفشلان بدمج المحرك. لا شيء غيرهما في الخادم.

**الممنوع:** لا مكتبة جديدة (ولا `libsqlite3-sys` مباشرة: سؤال مفتوح للمالك في العقد)، ولا تغيير في العقد، ولا تلمس `crates/bi-server` ولا `crates/bi-store` ولا الواجهة ولا `install.md`، ولا `scripts/test-db.*`. ملفات لا تتجاوز 350 سطراً غير اختبارية (`scripts/check-rules.sh`).

## القبول
* `just check` كاملاً.
* `just test-db` بـ`MYSQL_PORT=33641 MARIADB_PORT=33642 POSTGRES_PORT=33643 COMPOSE_PROJECT_NAME=mijhar-sqlite`، لأن القالب والحارس والمستعرض مشتركة مع المحركين الآخرين: لا اختبار حي ينقص ولا يفشل.
* `just mem` مرتين بـ`PORT=8301`: مع MySQL مؤقتة على 33644 (حاوية `mijhar-sqlite-mem`)، ثم `MEM_KIND=sqlite`. الرقمان في التقرير بجانب رقم `main` قبل التغيير بالطريقة نفسها. وحجم الملف `target/release/mijhar` قبل وبعد (يُبنى `main` أولاً في مجلد مؤقت أو يُؤخذ من `cargo build --release` قبل أول commit). يُحذف `target/release` والحاوية بعده.
* **الأداء:** استعلام SQLite بلا استنساخ للنص ولا `Vec` للصفوف، وقراءة الغلاف المعلن لكل عمود مرة واحدة للاستعلام لا لكل صف.

## الإغلاق
`git merge main`، ثم `just check`، ثم `--ff-only` (لا push)، ثم احذف `target/` وحاوياتك. التقرير بالعربية في `docs/reports/sqlite-engine.md`: الجدول من الشريحة 1، وكل فحص بنتيجته، وما تحقق منه على SQLite المضمّن، وما بقي مفتوحاً.
