# تقرير إغلاق: sec-session-mode

المشكلة 3 في `docs/reports/security-review.md`: الجلسة كانت ترث وضع النصوص الذي ضبطه مدير القاعدة، فقد يرى الحارس استعلاماً غير الذي تنفّذه القاعدة. الآن كل اتصال جديد يفرض الوضع الذي يفترضه الحارس.

## ما تغيّر

* `crates/bi-engine/src/mysql/session.rs`: `prepare` يقرأ `VERSION()` و`@@SESSION.sql_mode` في استعلام واحد، ثم يرسل أمر `SET` واحداً يجمع القراءة فقط و`sql_mode` والمهلة. دالة `without_string_modes` تحذف `NO_BACKSLASH_ESCAPES` و`ANSI_QUOTES` و`ANSI` و`ORACLE` وتُبقي الباقي بترتيبه. `kill_statement` صارت تعيد التعيين وحده (`max_execution_time = N`) بلا `SET SESSION`. اختبارات وحدة وأربعة اختبارات حية.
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

## قرار اتخذته بنفسي: حذف `ORACLE`

جربت على MariaDB 11.4 أن `sql_mode='...,ORACLE'` يُوسَّع إلى قائمة فيها `ANSI_QUOTES`، وأن إعادة تعيين القائمة بلا `ANSI_QUOTES` وبـ`ORACLE` فيها يُعيد `ANSI_QUOTES` من جديد. أي أن حذف الثلاثة المطلوبة وحدها يترك ثغرة في MariaDB. فأضفت `ORACLE` إلى القائمة المحذوفة (لا وجود له في MySQL). الثمن: مدير قاعدة MariaDB ضبط `ORACLE` يفقده في جلسات مِجهَر، وهو وضع لا يفهمه الحارس أصلاً. باقي الأوضاع التي يجلبها `ORACLE` (مثل `NO_KEY_OPTIONS`) تبقى. إن رأى المراجع غير ذلك فهو سطر واحد في `STRING_MODES`.

ملاحظة: `ANSI` يجلب معه `PIPES_AS_CONCAT` و`IGNORE_SPACE` و`ONLY_FULL_GROUP_BY` و`REAL_AS_FLOAT`؛ تبقى كما ضبطها المدير لأن العقد يحذف الثلاثة فقط، وهي لا تغيّر حدود النص.

## الذهاب إلى القاعدة عند فتح اتصال

* قبل: 3 في MySQL وMariaDB (`SELECT VERSION()` ثم `SET SESSION TRANSACTION READ ONLY` ثم `SET max_*_time`). وفي PostgreSQL: 1.
* بعد: 2 في MySQL وMariaDB (قراءة الإصدار والوضع، ثم `SET` واحد). وفي PostgreSQL: 1 بلا تغيير (الإعداد أضيف إلى `set_config` الموجود).
* لا شيء مع كل استعلام. قراءة `sql_mode` هنا لحذف ثلاثة أوضاع منه، لا لتمريره إلى الحارس، فلا يخالف العقد.
* استعملت `transaction_read_only = 1` بدل `SET SESSION TRANSACTION READ ONLY` لأن الثاني لا يقبل الجمع مع غيره في أمر واحد؛ المتغير نفسه الذي يضبطه، وما زال اختبار `writes_fail_on_the_server` يقرأه وينجح على الخادمين.

## الفحوص

* `just test-db` (`MYSQL_PORT=33533 MARIADB_PORT=33534 POSTGRES_PORT=33535`): نجح كله على MySQL 8 وMariaDB 11 وPostgreSQL 17، وكل الاختبارات الحية الموجودة نجحت كما هي.
* `just mem` بـ`PORT=8203` وMySQL مؤقتة على 33536 (حمل query-mix، 216 طلباً، كلها ردّت كما هو متوقع). القياس على macOS فيدل على الاتجاه فقط (الحد الرسمي على Linux):

  | | بعد البدء | بعد الحمل | بعد 60 ثانية هدوء |
  | --- | --- | --- | --- |
  | قبل الإصلاح | 13.2 MB | 73.8 MB | 14.4 MB |
  | بعد الإصلاح | 13.0 MB | 63.5 MB | 13.5 MB |

  الفرق ضمن تذبذب القياس: الإصلاح لا يضيف ذاكرة. حُذف `target/release` والحاوية `mijhar-sec-session-mem` بعد القياس.
* `just check` بعد `git merge main`: نجح كاملاً (خرج 0).

## هل المشكلة في 1.0.x؟

نعم في MySQL وMariaDB: `v1.0.2` لا يضبط `sql_mode` أبداً (`prepare` يرسل القراءة فقط والمهلة فقط)، و`template.rs::skip_quoted` فيه يعامل `\` مهرّباً دائماً. لا PostgreSQL في 1.0.x أصلاً. فمن ينشر إصلاحاً لـ1.0.x عليه أن يأخذ تغيير `mysql/session.rs` وحده.

## افتراضات وأسئلة مفتوحة

* أخذت أن `ORACLE` يُحذف (انظر أعلاه).
* لم أتحقق من نسخ أقدم من MySQL 8.4 وMariaDB 11.4 (صور `test-db`).
* `target/` باقٍ للمراجع، ولم أنفذ `--ff-only`.
