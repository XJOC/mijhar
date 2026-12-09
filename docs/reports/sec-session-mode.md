# تقرير إغلاق: sec-session-mode

المشكلة 3 في `docs/reports/security-review.md`: الجلسة كانت ترث وضع النصوص الذي ضبطه مدير القاعدة، فقد يرى الحارس استعلاماً غير الذي تنفّذه القاعدة. الآن كل اتصال جديد يفرض الوضع الذي يفترضه الحارس.

## ما تغيّر

* `crates/bi-engine/src/mysql/session.rs`: `prepare` يقرأ `VERSION()` و`@@SESSION.sql_mode` في استعلام واحد، ثم `SET SESSION TRANSACTION READ ONLY` كما كان، ثم `SET SESSION sql_mode = '...', max_*_time = N` واحد يجمع الوضع والمهلة. دالة `without_string_modes` تحذف `NO_BACKSLASH_ESCAPES` و`ANSI_QUOTES` و`ANSI` و`ORACLE` و`MSSQL` و`POSTGRESQL` و`DB2` و`MAXDB` وتُبقي الباقي بترتيبه. `kill_statement` صارت تعيد التعيين وحده (`max_execution_time = N`) بلا `SET SESSION`. اختبارات وحدة وأربعة اختبارات حية.
* `crates/bi-engine/src/postgres/session.rs`: أضيف `set_config('standard_conforming_strings', 'on', false)` إلى الاستعلام الموجود. اختبار حي واحد.
* `docs/reports/sec-session-mode.md`: هذا التقرير.

## الاختبار قبل الإصلاح وبعده

الاختبار الحي يفتح اتصالاً خاماً، ويضبط جلسته على الوضع المعيب، ثم يمرره على `prepare` نفسها التي تمر بها كل جلسة، ثم يقرأ الوضع. نتيجته **قبل** الإصلاح (commit `test(engine/session)` وحده)، على MySQL 8 وMariaDB 11، ثلاث حالات فاشلة في كل منهما:

```
sql_mode after prepare, from `STRICT_TRANS_TABLES,NO_BACKSLASH_ESCAPES`: NO_BACKSLASH_ESCAPES,STRICT_TRANS_TABLES
sql_mode after prepare, from `STRICT_TRANS_TABLES,ANSI`: REAL_AS_FLOAT,PIPES_AS_CONCAT,ANSI_QUOTES,IGNORE_SPACE,ONLY_FULL_GROUP_BY,ANSI,STRICT_TRANS_TABLES
standard_conforming_strings after prepare: off      (PostgreSQL 17)
```

**بعد** الإصلاح كلها تنجح:

```
sql_mode after prepare, from `STRICT_TRANS_TABLES,NO_BACKSLASH_ESCAPES`: STRICT_TRANS_TABLES
sql_mode after prepare, from `STRICT_TRANS_TABLES,ANSI`: REAL_AS_FLOAT,PIPES_AS_CONCAT,IGNORE_SPACE,ONLY_FULL_GROUP_BY,STRICT_TRANS_TABLES
standard_conforming_strings after prepare: on
```

حالات MySQL/MariaDB: `NO_BACKSLASH_ESCAPES` و`ANSI_QUOTES` و`ANSI`، كل واحد في اختبار، مع التوقع ألا تبقى الثلاثة وأن يبقى `STRICT_TRANS_TABLES`. وحالة رابعة على MariaDB فقط (تُتخطى على MySQL) هي `ORACLE`.

## حذف أوضاع MariaDB المركّبة (`ORACLE` و`MSSQL` و`POSTGRESQL` و`DB2` و`MAXDB`)

جربت على MariaDB 11.4 أن `sql_mode='...,ORACLE'` يُوسَّع إلى قائمة فيها `ANSI_QUOTES`، وأن إعادة تعيين القائمة بلا `ANSI_QUOTES` وبـ`ORACLE` فيها يُعيد `ANSI_QUOTES` من جديد. المراجع نبّه إلى أن `MSSQL` و`POSTGRESQL` و`DB2` و`MAXDB` مثلها (أوضاع مركّبة تجلب `ANSI_QUOTES` كما يفعل `ANSI`). فالخمسة كلها في `STRING_MODES` مع شرح في التعليق. لا وجود لها في MySQL 8. الثمن: مدير قاعدة MariaDB ضبط أحدها يفقده في جلسات مِجهَر، وهي أوضاع لا يفهمها الحارس أصلاً. باقي الأوضاع التي تجلبها (مثل `NO_KEY_OPTIONS`) تبقى. اختبار حي على MariaDB فقط (يُتخطى على MySQL) لكل واحد منها.

ملاحظة: `ANSI` يجلب معه `PIPES_AS_CONCAT` و`IGNORE_SPACE` و`ONLY_FULL_GROUP_BY` و`REAL_AS_FLOAT`؛ تبقى كما ضبطها المدير لأن العقد يحذف الثلاثة فقط، وهي لا تغيّر حدود النص.

## الذهاب إلى القاعدة عند فتح اتصال

* قبل: 3 في MySQL وMariaDB (`SELECT VERSION()` ثم `SET SESSION TRANSACTION READ ONLY` ثم `SET max_*_time`). وفي PostgreSQL: 1.
* بعد: 3 في MySQL وMariaDB أيضاً (`SELECT VERSION(), @@SESSION.sql_mode` ثم `SET SESSION TRANSACTION READ ONLY` ثم `SET sql_mode = ..., max_*_time = ...`). فالوضع طُوي في أمر المهلة بلا ذهاب إضافي. وفي PostgreSQL: 1 بلا تغيير (الإعداد أضيف إلى `set_config` الموجود).
* لا شيء مع كل استعلام. قراءة `sql_mode` هنا لحذف أوضاع منه، لا لتمريره إلى الحارس، فلا يخالف العقد.
* تعديل بعد المراجعة: في نسخة أولى جمعتُ القراءة فقط في أمر `SET` بالمتغير `transaction_read_only`، فصار العدد 2. المراجع نبّه إلى أن هذا المتغير غير موجود في MariaDB قبل 11.1 (كان `tx_read_only`)، فكان كل اتصال سيفشل على MariaDB 10.6 و10.11. أعدتُ `SET SESSION TRANSACTION READ ONLY` أمراً مستقلاً، فرجع العدد إلى 3 كما قبل الإصلاح.

## الفحوص

* `just test-db` بعد تعديلي المراجعة (`MYSQL_PORT=33533 MARIADB_PORT=33534 POSTGRES_PORT=33535`): نجح كله على MySQL 8 وMariaDB 11 وPostgreSQL 17، وكل الاختبارات الحية الموجودة نجحت كما هي.
* `just mem` (قبل تعديلي المراجعة، ولم يُعد تشغيله بطلب المراجع؛ التعديلان لا يضيفان حالة في الذاكرة) بـ`PORT=8203` وMySQL مؤقتة على 33536 (حمل query-mix، 216 طلباً، كلها ردّت كما هو متوقع). القياس على macOS يدل على الاتجاه فقط (الحد الرسمي على Linux):

  | | بعد البدء | بعد الحمل | بعد 60 ثانية هدوء |
  | --- | --- | --- | --- |
  | قبل الإصلاح | 13.2 MB | 73.8 MB | 14.4 MB |
  | بعد الإصلاح | 13.0 MB | 63.5 MB | 13.5 MB |

  الفرق ضمن تذبذب القياس: الإصلاح لا يضيف ذاكرة. حُذف `target/release` والحاوية `mijhar-sec-session-mem` بعد القياس.
* `just check` بعد تعديلي المراجعة وبعد `git merge main`: نجح كاملاً (خرج 0).

## هل المشكلة في 1.0.x؟

نعم في MySQL وMariaDB: `v1.0.2` لا يضبط `sql_mode` أبداً (`prepare` يرسل القراءة فقط والمهلة فقط)، و`template.rs::skip_quoted` فيه يعامل `\` مهرّباً دائماً. لا PostgreSQL في 1.0.x أصلاً. فمن ينشر إصلاحاً لـ1.0.x عليه أن يأخذ تغيير `mysql/session.rs` وحده.

## افتراضات وأسئلة مفتوحة

* لم أتحقق من نسخ أقدم من MySQL 8.4 وMariaDB 11.4 (صور `test-db`).
* `target/` باقٍ للمراجع، ولم أنفذ `--ff-only`.
