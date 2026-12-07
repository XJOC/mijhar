# تقرير الإغلاق: مسار engine-mysql

مسار الاستعلام يعمل كاملاً على MySQL 8.4 وMariaDB 11.4: قالب الفلاتر، ثم الحارس، ثم حد التزامن، ثم قراءة الصفوف واحداً واحداً إلى JSON أو CSV، مع الحدود والمهلة والإغلاق الصريح. لم يُعدَّل `template.rs` ولا `guard.rs`.

## ما تغيّر
* `Cargo.toml` (الجذر): سطر جديد `futures-util` بلا ميزات افتراضية، وتعليق فوقه. لم يُعدَّل سطر موجود.
* `Cargo.lock`: تغيّر تبعاً لميزة `mysql` في `sqlx` و`futures-util`.
* `crates/bi-engine/Cargo.toml`: `sqlx` بميزتي `mysql` و`tls-rustls`، و`futures-util`، وميزة `live-db` للاختبارات الحية.
* `crates/bi-engine/src/lib.rs`: يعرّف الوحدتين `executor` و`source`.
* `crates/bi-engine/src/error.rs`: ستة رموز جديدة: `source_kind_unsupported` و`source_not_configured` و`source_unavailable` و`query_failed` و`query_timeout` و`column_unreadable`.
* `crates/bi-engine/src/source.rs` (جديد): `SourceKind { MySql }`، و`ProjectSource` (إعدادات المشروع التي يملؤها الخادم)، و`Sources`: pool لكل مشروع يُنشأ عند أول طلب، و`invalidate` يزيله فوراً ويعيد future يغلقه.
* `crates/bi-engine/src/executor.rs` (جديد): `execute` بالترتيب الثابت، والنتيجة `Execution` (الحالة والمخرج وعدد الصفوف والمدة ورمز الخطأ)، وسطر `tracing` بلا SQL وبلا قيم.
* `crates/bi-engine/src/mysql/mod.rs`: يعرّف `session` و`types` و`read`.
* `crates/bi-engine/src/mysql/session.rs` (جديد): خيارات الاتصال (`pipes_as_concat(false)` و`timezone(None)` و`statement_cache_capacity(16)`)، وإعداد كل اتصال: كشف MariaDB، و`READ ONLY`، و`max_execution_time` أو `max_statement_time`.
* `crates/bi-engine/src/mysql/types.rs` (جديد): تحويل كل قيمة إلى `Cell` مستعارة، منقول المنطق من SQLPage 0.48 مع ذكر المصدر والرخصة في أوله.
* `crates/bi-engine/src/mysql/read.rs` (جديد): قراءة الصفوف بـ`fetch`، وربط القيم، وتحويل أخطاء الخادم إلى رموز، وإغلاق الاتصال بـ`close()` عند أي نتيجة غير القراءة الكاملة.
* `crates/bi-engine/tests/live_executor.rs` (جديد): اختبارات حية للمسار كاملاً خلف ميزة `live-db`.
* `scripts/test-db.compose.yml` (جديد): MySQL 8.4 وMariaDB 11.4 بتوقيت خادم `+03:00`، والبيانات في `tmpfs`.
* `scripts/test-db.sh` (جديد): يشغّل الحاويتين، وينشئ جدول `types` (عمود لكل نوع) وجدول `numbers` (1000 صف) ومستخدم `reader` بصلاحية `SELECT` فقط، ويشغّل الاختبارات على الاثنين، ثم يحذف الحاويتين.
* `justfile`: أمر `test-db` فقط.
* `docs/reports/engine-mysql.md`: هذا التقرير.

## نتائج الفحوص
* **`just check` بعد دمج main:** نجح (check-rules وfmt وclippy والاختبارات وtypecheck وlint وbuild).
* **`cargo clippy -p bi-engine --all-targets --features live-db -- -D warnings`:** نجح.
* **`just test-db`:** نجح على MySQL 8.4 وMariaDB 11.4، من حاويات جديدة، ولم تبقَ حاوية بعده. في كل قاعدة: 105 اختبارات في المكتبة (منها الحية) و9 في `live_executor.rs`.
* **`just mem 5` (على macOS):** قبل المسار 10.2 MB، وبعده 8.6 MB، من حد 50 MB. الفحص لا يمر بمسار الاستعلام بعد، لأن الخادم لا يستدعي `execute` حتى يُبنى `server-query`. لم يُشغَّل على Linux.
* **حجم الكود:** أكبر ملف جديد `executor.rs` بـ188 سطراً من غير الاختبارات. حد الـ60 سطراً للدالة يفرضه clippy ونجح.

## ما تثبته الاختبارات الحية
* الجلسة: `INSERT` يرفضه الخادم و`@@transaction_read_only = 1`، و`0 || 1` يعطي 1، و`NOW()` يزيد 180 دقيقة على UTC، والخادم يقتل استعلاماً بطيئاً (رمز 3024 في MySQL و1969 في MariaDB).
* الأنواع، بالبروتوكول الثنائي والنصي: `INT` و`BIGINT UNSIGNED` (القيمة القصوى بلا فقد) و`DECIMAL(20,4)` بنصه و`DOUBLE` و`TINYINT(1)` و`VARCHAR` و`TEXT` عربي و`DATE` و`DATETIME` و`TIMESTAMP` و`JSON` و`BIT`، وصف كامل من `NULL`، و`FLOAT` و`TIME` السالب، ونوع غير معروف (`GEOMETRY`) وثنائي غير UTF-8 بلا panic.
* المصادر: مشروعان لا يتشاركان pool، والإبطال يفتح pool جديداً بالإعدادات الجديدة، ومتغير البيئة الناقص لا يظهر اسمه في الخطأ.
* التنفيذ: استعلام بفلاتر يعيد JSON صحيحاً وCSV، والقطع عند `max_rows` وعند `max_bytes` يعلّم `truncated` والـpool (باتصال واحد) يعمل بعده، و`DELETE` يُرفض `blocked`، والمهلة تعيد `timeout` قبل مهلة Rust (أي أن الخادم هو من أوقفه)، وخطأ الخادم يعيد `query_failed` وحده.

## الافتراضات
1. **لم تُضف ميزتا `rust_decimal` و`json` إلى `sqlx`** رغم ذكرهما في ملف المسار: `DECIMAL` و`JSON` يُقرآن نصاً كما يرسلهما الخادم، فلا حاجة إليهما (قاعدة أقل الميزات).
2. **اختبارات الجلسة والأنواع والمصادر الحية داخل ملفاتها** (`#[cfg(feature = "live-db")]` في وحدة الاختبار)، لا في `tests/`: تحتاج دوالاً `pub(crate)`، واختبار `INSERT` يحتاج تجاوز الحارس، ولا أريد فتح واجهة عامة لذلك. اختبارات المسار الكامل في `tests/live_executor.rs`.
3. **`TINYINT(1)` يصير `true`/`false`** كما في SQLPage وMetabase؛ فالقيمة 2 تظهر `true`.
4. **`BIT` رقم دائماً،** حتى `BIT(1)`: `sqlx` لا يكشف عرض العمود، فلا يمكن تمييزه كما يفعل SQLPage.
5. **`JSON` يُكتب نصاً** (سلسلة JSON) لا كائناً، لأن MariaDB يخزنه `LONGTEXT` فلا يمكن تمييزه، وحتى يتطابق المحركان.
6. **`DATETIME` و`TIMESTAMP` بصيغة `2024-05-06T07:08:09`** بلا منطقة، كما في SQLPage، والكسر يظهر فقط إن وُجد.
7. **النص الثنائي غير الصالح UTF-8** يُكتب بعد استبدال البايتات غير الصالحة؛ هذه الحالة الوحيدة التي تنشئ `String` لخلية.
8. **أي نتيجة غير القراءة الكاملة تغلق الاتصال،** ومنها خطأ الخادم العادي (مثل عمود غير موجود). هذا أبسط وأضمن، وكلفته اتصال جديد بعد الخطأ.
9. **مهلة Rust = مهلة المشروع + ثانية.** انتظار اتصال من الـpool بعد هذا الموعد يعيد `source_unavailable`، والإغلاق ينتظر ثانية واحدة على الأكثر.
10. **`Sources::invalidate` يزيل الـpool فوراً، ويعيد future** ينتهي حين تنتهي الاستعلامات الجارية؛ الخادم يختار انتظاره أو تشغيله في مهمة.

## أسئلة مفتوحة وأمور للمدير
1. **الرموز الستة الجديدة تحتاج ترجمة في `ar.json`** (خارج حدود المسار): `source_kind_unsupported` و`source_not_configured` و`source_unavailable` و`query_failed` و`query_timeout` و`column_unreadable`.
2. **Docker على هذا الجهاز بلا إضافة `compose`.** ثُبّت `docker-compose` عبر Homebrew، و`test-db.sh` يستعمل `docker compose` إن وُجدت وإلا `docker-compose`. Docker نفسه يعمل عبر colima، وشُغّل أثناء المسار.
3. **تاريخ غير صالح مخزّن** (مثل `2024-00-10`، يقبله MySQL إن لم يكن `NO_ZERO_IN_DATE` مفعّلاً) يُفشل الاستعلام كله برمز `column_unreadable`. التواريخ الصفرية الكاملة تصير `NULL`.
4. **ظهر `../.cargo/config.toml`** في مجلد الـworktrees أثناء العمل (مجلد بناء مشترك)، وليس من هذا المسار.
5. **`just mem` لن يقيس مسار الاستعلام** حتى يستدعيه الخادم؛ فحص الحمل على Linux بقاعدة حقيقية (القسم 10، المرحلة 3) يبقى لمسار `mem-linux`.
