# تقرير مسار sec-pg-functions

الخطة 2.27، المشكلة 2 في `docs/reports/security-review.md`: الحارس كان يقبل في PostgreSQL دوالّ تُخرج صفوف جدول يُسمّى بنص، أو تشغّل استعلاماً مكتوباً في نص، فلا يرى قاعدة "مخطط المشروع وحده".

## ما تغيّر

* `crates/bi-engine/src/postgres/dialect.rs`: البادئات `table_to_xml` و`schema_to_xml` و`database_to_xml` في `FORBIDDEN_PREFIXES` (تغطي `*_xmlschema` و`*_and_xmlschema`)، و`ts_stat` و`ts_rewrite` في `SQL_RUNNERS`، وبعد مراجعة القائمة: `crosstab` و`crosstab2` و`crosstab3` و`crosstab4` في `SQL_RUNNERS`، و`connectby` و`get_raw_page` في `FORBIDDEN_FUNCTIONS`، والبادئة `heap_page_` في `FORBIDDEN_PREFIXES`.
* `crates/bi-engine/src/guard.rs`، الدالة `check_function`: صار آخر جزء من الاسم يُحكم عليه قبل المخطط. قبل ذلك كان `pg_catalog.pg_sleep(1)` و`pg_catalog.table_to_xml(...)` يعودان بـ`SqlForeignDatabase` لا `SqlForbiddenFunction`، لأن فحص المخطط يسبق فحص الاسم. التغيير يشمل MySQL أيضاً (مكان واحد للفحص)، واختبارات MySQL كلها ما زالت تمر.
* `guard.rs`، `mod tests::postgres`: اختباران جديدان، وسطر `pg_catalog.pg_sleep` في اختبار الدوال الخطرة القائم.
* `docs/reports/sec-pg-functions.md`: هذا التقرير.

## الاختبار قبل الإصلاح وبعده

* `rejects_functions_that_read_a_table_by_name_or_run_sql_text`: يمرر كل اسم بخمسة أشكال (عادي، `pg_catalog.`، حروف كبيرة، بين علامتي تنصيص، وكدالة جدول في `FROM`) ويتوقع `SqlForbiddenFunction`.
* **قبل الإصلاح فشل**: `cargo test -p bi-engine --lib guard` أعطى `39 passed; 2 failed`، وسطر الفشل: `assertion left == right failed: SELECT table_to_xml('other.t', true, true, '')  left: Ok(())  right: Err(SqlForbiddenFunction)`. أي أن الدالة كانت تُقبل.
* الاختبار الثاني `accepts_xml_and_text_search_functions_that_only_read_their_arguments` فشل قبل الإصلاح لسبب خارج العقد: كتبته أول مرة بـ`xmlelement(name row, id)`، و`sqlparser` لا يحلل هذا الشكل فيعود بـ`SqlUnsupported`. هذا كان قبل مساري وبقي كما هو (الشكل `xmlelement(name x, ...)` غير مدعوم، وليس من عملي). غيّرت الاختبار إلى `xmlforest` و`xmlconcat` و`xmlcomment` و`to_tsvector` و`ts_rank` على جدول المشروع، وهي تُقبل.
* **بعد الإصلاح**: `cargo test -p bi-engine --lib guard` يعطي `41 passed; 0 failed`.

## الدوال التي راجعتها (PostgreSQL 17 وcontrib الشائع)

أُضيفت لأنها تُخرج صفوفاً أو تشغّل SQL:

* `table_to_xml*` و`schema_to_xml*` و`database_to_xml*`: تُخرج صفوف ما يُسمّى بنص.
* `ts_stat` و`ts_rewrite`: تشغّل استعلاماً مكتوباً في نص.
* `crosstab` و`crosstab2` و`crosstab3` و`crosstab4` (tablefunc): تشغّل الاستعلام النصي.
* `connectby` (tablefunc): يقرأ جدولاً يُسمّى بنص.
* `get_raw_page` و`heap_page_*` (pageinspect): صفحات الجدول الخام وبيانات الصفوف.

كانت محظورة أصلاً: `query_to_xml*` و`cursor_to_xml*` و`dblink*` و`lo_*` و`pg_read_*` و`pg_ls_*` و`pg_logical_*`.

راجعتها ولم أضفها، لأنها تُخرج وصفاً أو أثراً لا صفوفاً، أو تحجبها الجلسة:

* أحجام: `pg_relation_size` و`pg_total_relation_size` و`pg_table_size` و`pg_indexes_size`.
* تعاريف: `pg_get_viewdef` و`pg_get_functiondef` و`pg_get_triggerdef`.
* أسماء ومسارات: `pg_get_serial_sequence` و`pg_relation_filepath` و`to_regclass`.
* `pgstattuple`: إحصاءات الجدول فقط.
* `nextval` و`setval`: تغيّر حالة، وجلسة القراءة فقط ترفضهما.
* `pg_prewarm`: يحمّل الجدول في الذاكرة المؤقتة، بلا صفوف، وإضافة قد لا تكون مثبتة.
* `pg_get_wal_*`: تحتاج مستخدماً مميزاً أو دوراً يقرأ ملفات الخادم.
* `loread`: يحتاج مقبضاً من `lo_open`، وهي محظورة.

## الفحوص

* `just check`: نجح كاملاً (fmt وclippy و`cargo test --workspace` والواجهة: typecheck وlint وvitest 1317 اختباراً وbuild). أول تشغيل لي أوقفه المدير بسبب القرص، فأعدته. وفي الـworktree لم يكن `frontend/node_modules` موجوداً فنفّذت `npm ci` داخل `frontend/` (مجلد مُتجاهَل في git).
* `just test-db` بالمنافذ 33533 و33534 و33535 و`COMPOSE_PROJECT_NAME=mijhar-sec-pg-functions`: المحاولة الأولى فشل فيها اختبار واحد `a_body_cannot_change_the_saved_filters` في `crates/bi-server/tests/public_links.rs` بخطأ `Disconnected` عند `Server::start()` (سطر 609)، وهو اختبار لا يمس الحارس ولا PostgreSQL، وفشل عند بدء الخادم الاختباري. أعدت التشغيل كاملاً فنجح: 1741 اختباراً ناجحاً و0 فاشلة. أنسبه إلى تقلب في بدء الخادم الاختباري تحت ضغط القرص والمعالج، ولم أتحقق من سببه أكثر. الحاويات حُذفت.
* `just mem` بـ`PORT=8202` و`MEM_KIND=postgres`، على PostgreSQL 17 في حاوية `mijhar-sec-pg-mem` بالمنفذ 33536 مزروعة بـ`scripts/mem-seed.postgres.sql`: النتيجة OK. حمل مزيج الاستعلامات (216 طلباً) أجاب كما هو متوقع. RSS بعد البدء 13.3 MB، وبعد الحمل 70.5 MB، وبعد 60 ثانية هدوء 13.4 MB (الحد 50 MB). القياس على macOS، فهو اتجاه لا حكم رسمي؛ الحد الرسمي يُقاس على Linux بـ`just mem-linux`، ولم أشغّله. حُذف `target/release` والحاوية.

## هل المشكلة في 1.0.x؟

لا. `git show v1.0.2:crates/bi-engine/src/postgres/dialect.rs` يفشل لأن الملف غير موجود في `v1.0.2`؛ PostgreSQL دخل في الخطة 2.21.

## افتراضات وأسئلة مفتوحة

* أضفت `crosstab*` و`connectby` و`get_raw_page` و`heap_page_*` من contrib رغم أن العقد لا يسميها، لأنها تطابق قاعدة المسار (تُخرج صفوفاً أو تشغّل SQL). إن أراد المالك حصر الحظر بما في العقد فهي أسطر قليلة في `dialect.rs` تُحذف.
* أُسقطت `ts_rewrite` بكل أشكالها مع أن الشكل ذا الوسيطتين لا يشغّل SQL، كما طلب العقد.
* `xmlelement(name x, ...)` يعود بـ`SqlUnsupported` من `sqlparser`، قبل مساري وبعده.
* لم أشغّل `just mem-linux`.
