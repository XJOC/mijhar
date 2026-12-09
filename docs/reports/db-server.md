# تقرير المسار: db-server

قاعدة المشروع من شاشة الإدارة، جهة الخادم (الخطة 2.22). المشروع يقبل الآن العنوان والمنفذ والمستخدم وكلمة المرور، والكلمة مشفّرة بمفتاح `SECRET_KEY`. `env_url_key` يبقى طريقة ثانية.

## ما تغيّر ملفاً ملفاً

### الترحيل والمستودع (`bi-store`)
* `crates/bi-store/migrations/006_project_connection.sql`: إعادة بناء `projects` كما في العقد، مع نقل `sqlite_sequence` قبل حذف الجدول القديم.
* `crates/bi-store/src/models.rs`: `Project` يحمل `env_url_key` اختيارياً وأعمدة الاتصال الأربعة. نوع جديد `SealedPassword` (بايتات) يخفي محتواه في `Debug`.
* `crates/bi-store/src/repos/projects.rs`: `ProjectInput.connection` من نوع `ConnectionInput` (`EnvUrl` أو `Fields`)، فلا يوجد مشروع بالطريقتين أو بلا طريقة. `update` يُبقي الكلمة المحفوظة إن لم تأتِ كلمة، ويمسح الاتصال والكلمة عند التحويل إلى `EnvUrl`.
* `crates/bi-store/tests/migrations.rs`: اختبار الترحيل المكتوب في العقد (مشروعان ومشروع محذوف، مجلدات ولوحات وبطاقات وصلاحيات وسجلات؛ الصفوف باقية، `foreign_key_check` فارغ، `foreign_keys = 1` على كل اتصال، المعرّف التالي أكبر من المحذوف).
* `crates/bi-store/tests/projects_folders.rs` و`tests/common/mod.rs`: اختبارات الاتصال من الحقول، وإخفاء `Debug`، وقيود المخطط.

### المحرك (`bi-engine`)
* `crates/bi-engine/src/source.rs`: `ProjectSource.connection` من نوع `Connection` (`EnvUrl` أو `Fields`)، ونوع `Password` بلا `Debug` ولا `Serialize`. `open()` يبني `MySqlConnectOptions` من الحقول مباشرة. كلمة غائبة: `SourceNotConfigured`. فرع `postgres` بقي على `env_url_key` وحده، والحقول له ترد `SourceKindUnsupported` (الخادم يرفضها قبل ذلك بـ`invalid_input`).
* `crates/bi-engine/src/mysql/session.rs`: دالة `field_options` ودالة `tuned` المشتركة مع الرابط.
* `crates/bi-engine/src/executor.rs` واختبارات `crates/bi-engine/tests/live_*.rs`: تحديث بناء `ProjectSource` فقط.

### الخادم (`bi-server`)
* `crates/bi-server/src/secret.rs` (جديد): المكان الوحيد الذي يستعمل `chacha20poly1305`. `SecretKey` (`Debug` لا يطبعه)، `seal` بـnonce عشوائي من `getrandom` يُكتب قبل النص، `open` يفشل بخطأ لا يحمل تفاصيل.
* `crates/bi-server/src/config.rs`: قراءة `SECRET_KEY` (64 hex، وإلا لا يبدأ الخادم برسالة تذكر الاسم لا القيمة، وغيابه مسموح). تعيد استعمال `auth::hex::decode`.
* `crates/bi-server/src/auth/mod.rs`: `hex` صار `pub(crate)` ليستعمله `config`.
* `crates/bi-server/src/error.rs`: `SecretKeyMissing` و`SecretKeyMismatch` بـ503.
* `crates/bi-server/src/query/mod.rs`: `project_source` صار يأخذ `&AppState` وهو المكان الوحيد الذي تُفك فيه الكلمة، وسطر `warn` بـ`project_id` وحده عند الفشل. تبعاً له `runnable_source` و`values_source` وبقية المستدعين (`preview.rs` و`widgets.rs` و`filter_values.rs` و`explorer/mod.rs`) بتغيير سطر واحد.
* `crates/bi-server/src/routes/admin/projects.rs`: شكل Project الجديد، وقواعد `connection` و`password: null` والطريقة الواحدة و`postgres`، والمفاتيح الإلزامية حتى لو `null`، و`503 secret_key_missing` قبل أي كتابة. `ConnectionFields` بلا `Debug` يطبع الكلمة.
* `crates/bi-server/src/routes/admin/mod.rs`: تسجيل ملفات الاختبار.
* `crates/bi-server/src/routes/admin/project_connection_tests.rs` (جديد): قواعد الاتصال والحدود وغياب المفتاح وبقاء الكلمة ومفتاح خاطئ.
* `crates/bi-server/src/routes/admin/project_secrecy_tests.rs` (جديد): اختبارات الأمان (أدناه).
* `crates/bi-server/src/routes/admin/project_live_tests.rs` (جديد، `live-db`): اتصال حقيقي بكلمة فيها `@` و`/` و`:` و`#` و`?` و`%`، وتغيير الكلمة وحدها يفتح pool جديداً، والسجل نظيف.
* `crates/bi-server/src/log_capture.rs` (جديد، اختبارات): التقاط كل أحداث `tracing` بمستوى `trace` لكل الأهداف. مشترك واحد للعملية يوجّه كل حدث إلى التقاط خيطه، لأن مشتركاً لكل اختبار يتسابق مع بقية الاختبارات على الأحداث المفعّلة ويضيّع بعضها.
* `crates/bi-server/src/test_support.rs` و`crates/bi-server/src/rbac.rs` و`crates/bi-server/src/routes/filter_values/tests.rs` و`crates/bi-server/src/main.rs`: تحديث الأدوات والبناء، و`state_with_key`.
* `crates/bi-server/Cargo.toml`، و`Cargo.toml` (سطر `chacha20poly1305 0.11` بلا ميزات افتراضية، `alloc` فقط)، و`Cargo.lock`، و`scripts/approved-deps.txt`.

### الأدوات والواجهة والوثائق
* `tools/metabase-import/src/mbql/write/live.rs` و`tools/metabase-import/tests/common/mod.rs`: بناء فقط بعد تغيّر النموذج.
* `scripts/mem-load.sh`: إضافة `"connection":null` إلى جسم إنشاء المشروع، وإلا يرده الخادم بـ422 (المفاتيح إلزامية). الملف خارج القائمة المسموحة؛ التعديل سطر واحد لازم لبقاء `just mem` يعمل، فانتبه له.
* `frontend/src/api/types.ts`: أنواع `ProjectConnection` و`ProjectConnectionInput`، و`Project.connection` اختياري.
* `frontend/src/i18n/ar.json` و`frontend/src/i18n/en.json`: `errors.secret_key_missing` و`errors.secret_key_mismatch`.
* `docs/deploy/install.md`: سطر `SECRET_KEY` (التوليد، وأنه لا يُحفظ مع النسخة، وأن تغييره يعني إعادة إدخال الكلمات).

## اختبارات الأمان (الشريحة 5)
كلمة مميزة واحدة (`Zq9-marker@/:pw`) تمر على كل الطرق، في `project_secrecy_tests.rs`:
* `no_response_holds_the_password`: أجسام `POST` و`PUT` و`GET` و`test` و`run` الفاشل و`preview-sql` والطلبات المرفوضة لا تحوي الكلمة ولا المفتاح ولا مفتاح `password`.
* `the_log_holds_neither_the_password_nor_the_key_at_trace_level`: التقاط `trace` لكل الأهداف أثناء الحفظ واختبار اتصال إلى `127.0.0.1:1`، مع شاهد أن السجل غير فارغ.
* `no_file_the_server_writes_holds_the_password`: ملف SQLite و`-wal` وملف `backup::write`، مع شاهد أن الملفات تحوي المشروع.
* `debug_output_holds_neither_password_nor_key_nor_ciphertext`: `Debug` لـ`Project` و`ProjectSource` و`Config`.
* `one_password_saved_twice_is_stored_as_two_different_values` و`a_mismatched_key_answers_a_code_and_nothing_else`: nonce مختلف، وفك بمفتاح آخر يفشل.
* على MySQL حقيقي: `fields_connect_with_a_password_a_url_could_not_carry` و`a_changed_password_alone_opens_a_new_pool_and_the_log_stays_clean` (كلمة صحيحة ثم خاطئة ثم صحيحة، والسجل الملتقط بلا الكلمتين ولا المفتاح).
* وحدات: `secret.rs` (التشفير والفك وحدود المفتاح وإخفاء `Debug`)، `config.rs` (الرسالة تذكر الاسم لا القيمة)، `source.rs` (`Debug` للمصدر والمخزن والـpool).

## نتائج الفحوص (البند د)
* `just check` كاملاً بعد `git merge main`: نجح (exit 0). يشمل `cargo fmt --check` و`cargo clippy --workspace --all-targets -D warnings` و`cargo test --workspace` (الخادم 287 اختباراً، والمحرك 160، والمستودع 17 في ملف الاختبارات الأكبر) و`check-rules` و`typecheck` و`lint` واختبارات الواجهة و`build`.
* `just test-db` (المنافذ 33501 و33502 و33504 و`COMPOSE_PROJECT_NAME=mijhar-db-server`): نجح على MySQL 8 وMariaDB 11 وPostgreSQL 17 (الخادم 307 اختباراً حياً، والمحرك 172 على MySQL وMariaDB). المحاولة الأولى فشل فيها اختبار توقيت واحد في المحرك (`postgres::session::...::the_server_stops_a_long_query`، حد 5 ثوانٍ تحت حمل الجهاز) وهو كود لم أمسّه؛ أعدت التشغيل كاملاً فنجح.
* `just mem` (`PORT=8161`، MySQL مؤقتة على 33503، هدوء 30 ثانية بدل 60، على macOS فالأرقام اتجاه لا حد رسمي): مشروع بـ`env_url_key` (قبل): بعد البدء 12.3 MB، بعد الحمل 74.4 MB، بعد الهدوء 11.8 MB. مشروع من الحقول بكلمة مشفّرة وفك لكل طلب (بعد): 12.4 MB، 67.8 MB، 11.8 MB. الميزانية 50 MB، النتيجة OK في الحالتين. لم أبنِ نسخة `main` منفصلة (القرص ضيق)، فـ"قبل" هو الفرع نفسه بطريقة المتغير. لم أشغّل `just mem-linux`.
* `target/release` والحاوية `mijhar-db-mem-mysql` حُذفا بعد القياس، وحاويات `test-db` تُحذف بالسكربت.

## الافتراضات والأسئلة المفتوحة
1. **الواجهة الحالية ستفشل حتى يُدمج `db-web`:** العقد يجعل `connection` مفتاحاً إلزامياً في جسم `POST` و`PUT`، ونموذج المشروع الحالي لا يرسله، فيرد الخادم `422`. `types.ts` حُدّث بما يبقي typecheck ناجحاً فقط (`ProjectFields.env_url_key` بقي `string` و`connection` غير موجود في الطلب)، ويكمله `db-web`. يُستحسن دمج المسارين معاً.
2. **`scripts/mem-load.sh`** عُدّل سطراً واحداً خارج القائمة المسموحة (انظر أعلاه). و`.env.example` لم يُحدَّث بسطر `SECRET_KEY` لأنه خارج القائمة: يلزم سطر في مسار آخر.
3. **انتقال الصف إلى `Fields` بلا كلمة:** تحويل مشروع من `env_url_key` إلى حقول بـ`password: null` يتركه بلا كلمة (`has_password: false`) والتشغيل `source_not_configured`، كما في العقد.
4. **حد الكلمة:** 256 حرفاً قد تصل إلى نحو 1 KB بايتات في UTF-8، فالنص المشفّر أكبر من "300 بايت" في الأداء؛ الأثر ما زال صغيراً (فك لكل تشغيل بلا كاش).
5. **تغيير المفتاح:** بلا تدوير كما في العقد؛ العلاج إعادة إدخال الكلمة، والخادم يرد `secret_key_mismatch` ويكتب `warn` بـ`project_id` وحده.
6. **الترحيل 006 يعمل خارج معاملة sqlx** (`-- no-transaction`). إن فشل في منتصفه يبقى الاتصال بمعاملة مفتوحة والمفاتيح الأجنبية مطفأة، لكن الخادم لا يكمل الإقلاع في هذه الحالة.
