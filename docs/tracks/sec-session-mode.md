# المسار: sec-session-mode

| | |
| --- | --- |
| المرحلة | الإصدار الثاني، إصلاحات مراجعة الأمان، الثالث من خمسة (الخطة 2.27) |
| الفرع | `track/sec-session-mode` |
| الـworktree | `../mijhar-wt/sec-session-mode` |
| يعتمد على | `main` بعد دمج `sec-pg-functions` |
| بعده | `sec-sqlx-log` |

## الهدف
بعد هذا المسار تعمل كل جلسة على قاعدة مشروع بوضع النصوص الذي يفترضه الحارس، مهما ضبط مدير القاعدة: فما يراه الحارس نصاً تراه القاعدة نصاً.

**العقد:** `PROJECT_PLAN.md` القسم 7، البند 2، فقرة "وضع النصوص يفرضه مِجهَر (الخطة 2.27)"، والقسم 0 (قرار "وضع النصوص يُفرض لا يُكتشف"). والمشكلة 3 في `docs/reports/security-review.md`. لا تغيّر العقد.

## الشرائح (اختبار فاشل أولاً في كل واحدة)
1. **الاختبار الفاشل أولاً (حي، `live-db`):** اتصال MySQL، ثم MariaDB، يضبط جلسته على `NO_BACKSLASH_ESCAPES` ثم `ANSI_QUOTES` ثم `ANSI` (كل واحد في حالة)، ثم يمر بدالة الإعداد التي تمر بها كل جلسة (`prepare` في `crates/bi-engine/src/mysql/session.rs`)، ثم يقرأ `@@SESSION.sql_mode` ويتوقع خلوه منها، وبقاء ما سواها (مثل `STRICT_TRANS_TABLES`). ومثله في PostgreSQL مع `standard_conforming_strings = off` ثم `prepare` في `postgres/session.rs`. سجّل في التقرير أنه فشل قبل الإصلاح. هذا الاختبار يحوّل المشكلة من "محتمل" إلى "مؤكدة".
2. **الإصلاح:** في أمر الإعداد الموجود في كل `prepare`، بلا ذهاب إضافي إلى القاعدة إن أمكن (إن لزم أمر ثانٍ فاكتب السبب في التقرير). MySQL: احذف الثلاثة من القائمة وأبقِ الباقي، وانتبه أن `ANSI` يُعيد `ANSI_QUOTES` إن بقي في القائمة. اختبر على MySQL 8 وMariaDB 11 معاً.
3. **اختبار أن الاستعلام العادي لم يتغير:** الاختبارات الحية الموجودة كلها تنجح كما هي.

## الأداء
* لا ذهاب إضافي إلى القاعدة عند فتح الاتصال (الإعداد في الأمر نفسه)، ولا شيء مع كل استعلام.
* يمس مسار الاستعلام، فـ`just mem` قبل الإغلاق، وسجّل RSS قبل وبعد.

## الملفات المسموح تعديلها
* `crates/bi-engine/src/mysql/session.rs` و`crates/bi-engine/src/postgres/session.rs` واختباراتهما الحية.
* `docs/reports/sec-session-mode.md`.

**الممنوع:** لا قراءة لـ`sql_mode` لتمريره إلى الحارس (العقد اختار الفرض). لا تغيير في العقد. لا تقرأ `target/metabase-export` في مجلد `main`.

## الفحوص
* `export CARGO_TARGET_DIR="$PWD/target"`، و`just check` كاملاً.
* `just test-db` بـ`MYSQL_PORT=33533 MARIADB_PORT=33534 POSTGRES_PORT=33535 COMPOSE_PROJECT_NAME=mijhar-sec-session-mode`.
* `just mem` بـ`PORT=8203`، وMySQL مؤقتة على 33536 (حاوية `mijhar-sec-session-mem`). يُحذف `target/release` والحاويات بعده. لا تلمس 8080.

## الإغلاق
التقرير بالعربية في `docs/reports/sec-session-mode.md`: ما تغيّر، والاختبار قبل الإصلاح وبعده، وكل فحص، و**سطر: هل المشكلة في 1.0.x** (تحقق بـ`git show v1.0.2:crates/bi-engine/src/mysql/session.rs`). ثم `git merge main`، ثم `just check`. **لا تنفّذ `--ff-only`:** المراجع يراجع الفرع ثم يدمجه.
