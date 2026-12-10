# تقرير: sqlite-engine

الخطة 2.34، المحرك. مشروع نوعه `sqlite` يعمل في المحرك كمشروع PostgreSQL: استعلام وفلاتر وتصدير CSV وExcel ومستعرض جداول وصفوف النقر، بالحارس والحدود والكاش نفسها، وبملف يُفتح للقراءة فقط ولا يُنشأ. الخادم والواجهة في `sqlite-server`.

## 1. نقاط التفرع بحسب النوع (قبل الكود)

القاعدة: `match` على `SourceKind` في مكان واحد لكل مسؤولية، بلا trait.

| المسؤولية | قبل | ما أُضيف لـSQLite |
| --- | --- | --- |
| `source.rs`: `SourceKind` و`Pool` و`open` و`read` و`catalog` و`close` | `MySql` و`Postgres` | `Sqlite` في الستة، وملف الرابط من `url_alone` (للـPostgreSQL والـSQLite معاً) |
| الجلسة | `mysql/session.rs`، `postgres/session.rs` | `sqlite/session.rs`: فتح للقراءة فقط بلا إنشاء، و`query_only` و`trusted_schema = OFF` و`cache_size` و`temp_store = MEMORY` و`hard_heap_limit`، وفحص الملف قبل كل اتصال، ومعالج التقدّم |
| القراءة صفاً صفاً | `mysql/read.rs`، `postgres/read.rs` | `sqlite/read.rs` بالبنية نفسها، وبالمعالج الذي يقطع الاستعلام عند موعده |
| الأنواع | `mysql/types.rs`، `postgres/types.rs` | `sqlite/types.rs`: من طريقة التخزين، والنوع المعلن يضيف المنطقي والتاريخ |
| `template.rs` | `quoted_end` و`comment_end` بـ`postgres: bool` | الماسح انتقل إلى `template/lex.rs` (كان الملف على 340 من 350 سطراً) بـ`SourceKind`، وفرع SQLite: `?`، وبلا هروب `\`، و`--` دائماً تعليق، و`/* */` لا يتداخل، و`#` ليس تعليقاً |
| الحارس | `mysql/dialect.rs`، `postgres/dialect.rs` | `sqlite/dialect.rs` و`guard/sqlite_tests.rs`، وفحص NUL في `guard/lexical.rs`، ورفض الاسم بين `[` و`]` فيه `]` في `guard.rs` |
| `dialect.rs` (الاقتباس والعلامة) | backtick و`?`، و`"` و`$n` | `"` و`?` |
| `explorer.rs` | `LIKE` و`ILIKE` | `LIKE ... ESCAPE '!'` والمساواة `"col" = ?` |
| `drill.rs` | `CAST(.. AS text)` للـPostgreSQL | `CAST(.. AS TEXT)` لـSQLite |
| `executor.rs` | لا تغيير | لا تغيير (يمرّر `project.kind`) |
| الكتالوج | `information_schema`، `pg_catalog` | `sqlite/catalog.rs` من `sqlite_schema` و`pragma_table_xinfo` و`pragma_foreign_key_list`، جدولاً جدولاً |

## 2. ما تغيّر ملفاً ملفاً

* `crates/bi-engine/src/sqlite/{mod,session,read,catalog,types,dialect}.rs`: وحدة SQLite كلها (القسم 1).
* `crates/bi-engine/src/source.rs`: `SourceKind::Sqlite` و`Pool::Sqlite` و`url_alone`.
* `crates/bi-engine/src/template.rs`، `template/lex.rs`: الماسح بـ`SourceKind`، والعلامة `?` لـSQLite، وستة اختبارات لقواعده، و`is_valid_date` صار `pub(crate)` (يقرأه `sqlite/types.rs`).
* `crates/bi-engine/src/guard.rs`، `guard/lexical.rs`، `guard/sqlite_tests.rs`: فروع SQLite، ورفض NUL، ورفض اسم القوسين المشطور، و10 اختبارات دفاعية تمرّ فيها نحو 250 صيغة استعلام.
* `crates/bi-engine/src/dialect.rs`، `explorer.rs`، `drill.rs`: الاقتباس والعلامة والبحث والمساواة وصفوف النقر، واختبارات الوحدة لكل منها.
* `crates/bi-engine/src/log_probe.rs`، `lib.rs`: أداة التقاط السجل صارت في كل بناء اختبار، ومعها `capture_all_threads` (خيط SQLite غير خيط الاختبار)، وما يخص الاختبارات الحية بقي خلف ميزتيها.
* `crates/bi-engine/tests/sqlite_support/mod.rs`، `sqlite_types.rs`، `sqlite_defence.rs`، `sqlite_explorer.rs`: اختبارات على ملفات حقيقية بلا Docker (تدخل في `cargo test` العادي).
* `crates/bi-server/src/routes/admin/projects.rs`، `routes/search/database_tests.rs`: سطران في اختبارين كانا يعدّان `sqlite` نوعاً غير مقروء (بإذن مكتوب في ملف المسار).
* `scripts/mem-load.sh`، `mem-check.sh`، `mem-seed.sqlite.sql`: `MEM_KIND=sqlite`، وبذرة `big` نفسها بـ200,000 صف.
* `docs/tracks/sqlite-engine.md`: ما قررته أثناء البناء (قناة الصفوف 16، و`temp_store`، واستثناء ملفي الخادم).

## 3. ما قررته أثناء البناء ولم يكن في العقد

| القرار | السبب (مُجرَّب لا مُقدَّر) |
| --- | --- |
| `row_buffer_size(16)` لا 2 | قياس 100,000 صف صغير (بناء الاختبار العادي): 2 = 1.13 ثانية، و8 = 0.45، و16 = 0.35، و32 = 0.41، و50 = 0.36. الصف الواحد أبطأ بثلاثة أضعاف (تبديل خيط لكل صف). 16 بسرعة 50 بثلثها مكاناً |
| `temp_store = MEMORY` | فرز 149 MB على SQLite المضمّن: بالملفات المؤقتة نجح بكتابة ملفات بحجم البيانات بجانب الخادم وبلا حد غير القرص، وفي الذاكرة فشل بـ`out of memory` تحت حد الكومة. اختبار: فرز 200 MB يفشل بـ`query_failed` ولا يترك `etilqs_*` |
| رفض اسم القوسين الذي فيه `]` | `[a]]b]` اسم واحد عند `sqlparser` (يضاعف قوس الإغلاق كما يضاعف علامة التنصيص) وعند SQLite اسم ثم `]` شاردة فيرفض الاستعلام. لا خطر اليوم (جُرّب)، لكن الحارس لا يعتمد على رفض غيره |
| الكتالوج جدولاً جدولاً | استعلام واحد يربط `sqlite_schema` بـ`pragma_table_xinfo` يفشل كله إن فشلت view واحدة (دالة ليست في هذه النسخة، أو وحدة جدول افتراضي غائبة: ملف من برنامج آخر). صار الفاشل وحده يُترك والباقي يُعرض. اختبار بـ view تستدعي `no_such_function` وأخرى `load_extension` |
| انتظار قفل ملف يبلغ المهلة = `query_timeout` | حين يحجز برنامج آخر الملف (`BEGIN EXCLUSIVE` والملف ليس WAL) يفشل الاتصال الجديد نفسه بـ`SQLITE_BUSY` قبل أي استعلام؛ كان يُرد `source_unavailable`، فصار `query_timeout` |
| الرابط لا يقبل `?` | `sqlite:///a.db?mode=rwc` خطأ إعداد صريح (`source_not_configured`) لا ملف اسمه `a.db?mode=rwc` غير موجود |

## 4. ما تحقق منه على SQLite المضمّن (3.54.1)

* `ATTACH` على اتصال مفتوح للقراءة فقط وفيه `query_only = ON` يقرأ ملفاً آخر، و`VACUUM INTO` ينشئ ملفاً فارغاً قبل أن يفشل. اختبار حي يُبيّن الاثنين على اتصال بخيارات المحرك نفسها، ثم أن الحارس يرد 25 صيغة (ATTACH وDETACH وPRAGMA وVACUUM وREINDEX وANALYZE وsqlite_master بأشكالها وdbstat ودوال الطرفية...) بـ`blocked` والملفان وحجم المجلد لا يتغيران.
* `PRAGMA hard_heap_limit = 128 MB` يعمل: `printf` بعرض 300 MB والنص المتضاعف وفرز 200 MB تفشل بـ`query_failed` والعملية والمشروع يكملان، وقيمة 20 MB تمر.
* معالج التقدّم يقطع حلقة CTE لا تنتهي عند مهلة 400 مللي ثانية، وبعدها يجيب استعلام بسيط على المشروع نفسه في أقل من ثانيتين.
* ملف WAL يُقرأ والتطبيق يكتب فيه، وبلا `-shm` في مجلد للقراءة فقط لا يُفتح.
* أنبوب (`mkfifo`) يعلّق الفتح بلا نهاية: يُرفض قبل الفتح بفحص `metadata` عند كل اتصال، ورابط رمزي لملف عادي يُتبع، ومجلد وجهاز ومسار نسبي وخيارات بعد `?` ورابط MySQL كلها `source_not_configured` بلا اسم الملف ولا المتغير ولا النص في الرسالة.
* ملف نص ليس قاعدة (`SQLITE_NOTADB`) يرد `query_failed` بلا حرف من محتواه.
* سجل `sqlx` مطفأ: اختبار ضابط (الخيارات العادية تكتب النص فيلتقطه الالتقاط) ثم خيارات المحرك لا تكتب لا نص استعلام (ولو بطيئاً فوق ثانية) ولا مسار ملف، ولا رسالة SQLite (`no such column`...)، ويكتب رمز النتيجة فقط.

## 5. نتائج الفحوص

| الفحص | النتيجة |
| --- | --- |
| `just check` (بعد دمج `main` فيه) | نجح كاملاً: Rust 1714 اختباراً ناجحاً و0 فاشل، والواجهة 1920 اختباراً (251 ملفاً) وbuild |
| `just test-db` بـ`MYSQL_PORT=33641 MARIADB_PORT=33642 POSTGRES_PORT=33643 COMPOSE_PROJECT_NAME=mijhar-sqlite` (MySQL 8.4 وMariaDB 11.4 وPostgreSQL 17) | 2621 اختباراً ناجحاً و0 فاشل، بعد آخر تعديل في الشيفرة. المحاولة الأولى انقطعت بخطأ بناء لأني عدّلت `sqlite/catalog.rs` أثناء تشغيل السكربت، فأعدته كاملاً |
| `just mem` على MySQL 8.4 مؤقتة (33644، حاوية `mijhar-sqlite-mem`)، `PORT=8301`، هدوء 60 ثانية، macOS | OK. بعد البدء 13.7 MB، وبعد الحمل 73.7 MB، وبعد الهدوء 14.3 MB (الحد 50). و`main` قبل التغيير بالطريقة نفسها (ملفه التنفيذي مبني قبل أول commit): 14.2 و83.8 و14.1 |
| `just mem` بـ`MEM_KIND=sqlite` على `scripts/mem-seed.sqlite.sql` (200,000 صف، ملف 23 MB) | OK. 13.6 MB بعد البدء، و80.7 بعد الحمل، و14.2 بعد الهدوء. أجابت الطلبات الـ216 كلها كما هو متوقع (النتائج المقطوعة والـ422 والتصدير وصفوف النقر والرابط العام). زمن الدفعة 9 ثوانٍ (4 إلى 7 لـMySQL: القراءة داخل العملية نفسها) |
| حجم `target/release/mijhar` (بلا `frontend/dist`، كلاهما) | قبل 20,546,752 بايت، بعد 20,747,328: **+200,576 بايتاً (196 KB، +0.98%)**. لا مكتبة ولا ميزة جديدة: الكود وحده |
| `just mem-linux` | لم يُشغَّل (الذاكرة على Linux فوق الحد أصلاً وأُجّلت، والقياس هنا على macOS اتجاه لا حكم رسمي) |
| الاختبارات الجديدة | 246 اختبار وحدة في `bi-engine` كلها (فيها اختبارات الحارس في `guard/sqlite_tests.rs`، وستة للقالب، وأخرى للجلسة والأنواع والكتالوج والسجل)، و35 اختباراً على ملفات حقيقية في `tests/sqlite_*.rs`: أنواع 8، ودفاع 12، ومستعرض وقالب وصفوف نقر 15. كلها في `cargo test` العادي بلا Docker |


## 6. الافتراضات والأسئلة المفتوحة

* **`libsqlite3-sys` مباشرة** (سؤال العقد): ما زال الحارس وحده الحاجز أمام `ATTACH` و`VACUUM INTO`، ولا حاجز في المحرك نفسه (`set_authorizer`). كل رفض له اختبار.
* **دالة واحدة طويلة** لا يقطعها معالج التقدّم (يُسأل بين الخطوات): قيمة ضخمة تمنعها حد الكومة، لكن `instr` أو `like` على نص ضخم تكمل حتى تنتهي.
* **أنواع معلنة بحجم** (`datetime(3)`) لا يقرأها `sqlx` تاريخاً، فتبقى نصاً كما خُزّنت. `tinyint(1)` (منطقي Laravel) يبقى رقماً 0 أو 1.
* **قاعدة بترميز UTF-16** تُقرأ نصوصها بأحرف بديلة (`sqlx` يقرأ بايتات التخزين). نادرة، ولم أعالجها.
* **حد الكومة للعملية كلها:** يشمل قاعدة التطبيق. حجمها أقل بكثير منه، لكن استعلام SQLite ضخم يقتطع منها فيفشل طلب آخر مؤقتاً إن حدث معه. المشكلة نفسها في MySQL وPostgreSQL تُعالَج بحد ذاكرة الحاوية.
* **خيط لكل اتصال** (`sqlx`)، وعددها `max_connections` للمشروع على الأكثر.
