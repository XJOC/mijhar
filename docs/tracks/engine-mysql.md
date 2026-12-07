# المسار: engine-mysql

| | |
| --- | --- |
| المرحلة | 3 (التنفيذ على MySQL وMariaDB) |
| الفرع | `track/engine-mysql` |
| الـworktree | `../mijhar-wt/engine-mysql` |
| يعتمد على | `engine-template` و`engine-guard` و`engine-output` (مدموجة) |
| يفتح الطريق لـ | `engine-explorer` و`server-query` و`mem-linux` |

## الهدف
مسار الاستعلام كاملاً على قاعدة حقيقية: اتصال لكل مشروع، وجلسة للقراءة فقط، وتحويل كل نوع MySQL إلى خلية تُكتب مباشرة، والتنفيذ بالحدود والمهلة. المرجع: القسم 7 البنود 1 إلى 5، والقسم 3 (SQLPage)، والقسم 4-ب و4-هـ في `PROJECT_PLAN.md`.

## الملفات المسموح تعديلها
* `crates/bi-engine/**` (ما عدا `template.rs` و`guard.rs`: إن احتجت تغييراً فيهما، اكتبه في التقرير)
* `scripts/test-db.sh` و`scripts/test-db.compose.yml` (جديدان)
* `justfile`: إضافة أمر `test-db` فقط، بلا تعديل أمر موجود
* `Cargo.toml` في الجذر: سطور جديدة فقط (`futures-util`). ميزات `sqlx` الإضافية (`mysql` و`tls-rustls` و`rust_decimal` و`json`) تُضاف في `crates/bi-engine/Cargo.toml`، لا بتعديل سطر الجذر.

لا تلمس `bi-store` ولا `bi-server` ولا `frontend`. المحرك لا يعرف `bi-store`: إعدادات المشروع تصله في `struct` بسيط يعرّفه هنا.

## قواعد خاصة بالمسار
* لا `fetch_all`. الصفوف تُقرأ بـ`fetch` واحداً واحداً، وكل خلية تصير `limits::Cell` مستعارة وتُكتب فوراً في `JsonWriter` أو `CsvWriter`. لا `serde_json::Value`، ولا `Vec` من الصفوف، ولا `String` لكل خلية إلا حيث لا مفر (واذكره في التقرير).
* كل ما يخص MySQL داخل `mysql/`. خارجه `match` على `SourceKind` في `source.rs` فقط. لا `trait Engine`.
* رابط الاتصال يُقرأ من متغير البيئة المسمّى في `env_url_key`، ولا يُسجَّل ولا يظهر في أي خطأ.
* `mysql/types.rs` ينقل منطق SQLPage (`src/webserver/database/sql_to_json.rs`، رخصة MIT، الإصدار 0.48) ولا ينسخ الملف. أول الملف يذكر المصدر والرخصة.
* `DATETIME` و`TIMESTAMP` تُقرآن `NaiveDateTime` بلا تحويل منطقة. `DECIMAL` يُكتب نصه كما هو، ولا يمر بـ`f64`. `BIGINT UNSIGNED` بلا فقد.
* **اختبارات القاعدة الحية:** ملفات في `crates/bi-engine/tests/` خلف ميزة Cargo اسمها `live-db`، فلا يشغّلها `just check`. الأمر `just test-db` يشغّل MySQL 8 وMariaDB 11 بـDocker على منافذ محلية، ويشغّل هذه الاختبارات على الاثنين، ثم يوقف الحاويتين. هذا هو الاستثناء الوحيد من قاعدة "لا شبكة في الاختبارات".
* مستخدم الاختبار في الحاويتين له `SELECT` فقط، حتى تثبت الاختبارات أن الكتابة تفشل من الخادم نفسه.

## الشرائح (commit لكل شريحة على الأقل)

### 1. قاعدة الاختبار
`scripts/test-db.compose.yml` و`scripts/test-db.sh` وأمر `just test-db`. جدول فيه عمود لكل نوع في القسم 4-ب، ومستخدم قراءة فقط.

### 2. `mysql/session.rs`
خيارات الاتصال: `pipes_as_concat(false)` و`timezone(None)` و`statement_cache_capacity(16)`. عند فتح كل اتصال: كشف MariaDB من `SELECT VERSION()`، و`SET SESSION TRANSACTION READ ONLY`، ومتغير قتل الاستعلام (`max_execution_time` بالميلي ثانية في MySQL، و`max_statement_time` بالثواني في MariaDB).
**اختبارات حية على الاثنين:** `INSERT` يفشل، و`||` يعمل كـOR، و`NOW()` بتوقيت الخادم لا UTC المفروض، واستعلام أطول من المهلة يقتله الخادم.

### 3. `mysql/types.rs`
**اختبار حي لكل نوع على الاثنين:** `INT` و`BIGINT UNSIGNED` (القيمة القصوى) و`DECIMAL` (20 خانة) و`DOUBLE` و`TINYINT(1)` و`VARCHAR` و`TEXT` (عربي) و`DATE` و`DATETIME` و`TIMESTAMP` و`JSON` و`BIT` و`NULL` لكل نوع. نوع غير معروف يُكتب نصاً أو يعيد خطأ برمز ثابت، ولا panic.

### 4. `source.rs`
`SourceKind { MySql }`، وpool لكل مشروع يُنشأ عند أول طلب بحد `max_connections`، ودالة تغلق pool مشروع وتزيله فوراً. نوع مشروع لم يُبنَ محركه يعيد `source_kind_unsupported`.
**اختبارات:** مشروعان لا يتشاركان pool، والإبطال يفتح pool جديداً بالإعدادات الجديدة، ومتغير بيئة ناقص يعيد خطأ بلا اسم المتغير في نصه للمستخدم.

### 5. `executor.rs`
الترتيب الثابت: `template::render` ثم `guard::check` ثم `QueryLimiter` ثم القراءة والكتابة. `tokio::time::timeout` فوق مهلة الخادم. عند القطع بـ`max_rows` أو `max_bytes` أو عند انتهاء المهلة يُغلق الاتصال صراحةً (`close().await`) ولا يعود إلى الـpool. النتيجة تحمل `Output` والحالة (`ok` أو `truncated` أو `timeout` أو `blocked` أو `error`) وعدد الصفوف والمدة ورمز الخطأ، ليكتبها الخادم في `query_logs`. السجل بـ`tracing` بلا نص SQL وبلا قيم.
**اختبارات حية:** استعلام بفلاتر يعيد JSON صحيحاً، وCSV للاستعلام نفسه، والقطع عند `max_rows` وعند `max_bytes` يعلّم `truncated` والـpool يبقى سليماً بعده، و`DELETE` يُرفض بـ`blocked` قبل الوصول إلى القاعدة، والمهلة تعيد `timeout`.

## شرط القبول
* `just check` يمر في الـworktree (شغّل `cd frontend && npm ci` مرة واحدة قبله).
* `just test-db` يمر على MySQL وMariaDB. إن لم يعمل Docker على الجهاز، توقف واكتب ذلك في التقرير؛ لا تدمج.
* `just mem 5` يمر، واذكر رقم RSS قبل المسار وبعده.
* لا ملف فوق ~350 سطراً من كود غير الاختبارات، ولا دالة فوق ~60 سطراً.
* ادمج نفسك حسب AGENTS.md القسم و-2، ثم تقرير الإغلاق حسب و-11.
