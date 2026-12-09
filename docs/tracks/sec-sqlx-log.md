# المسار: sec-sqlx-log

| | |
| --- | --- |
| المرحلة | الإصدار الثاني، إصلاحات مراجعة الأمان، الرابع من خمسة (الخطة 2.27) |
| الفرع | `track/sec-sqlx-log` |
| الـworktree | `../mijhar-wt/sec-sqlx-log` |
| يعتمد على | `main` بعد دمج `sec-session-mode` |
| بعده | `sec-csv-separator` |

## الهدف
بعد هذا المسار لا يكتب `sqlx` نص SQL لقاعدة المشروع في سجل الخادم، ولا حين يتجاوز الاستعلام ثانية.

**العقد:** `PROJECT_PLAN.md` القسم 7، البند 2، فقرة "`sqlx` لا يسجّل نص الاستعلام (الخطة 2.27)". والمشكلة 4 في `docs/reports/security-review.md`. لا تغيّر العقد.

## الشرائح (اختبار فاشل أولاً في كل واحدة)
1. **الاختبار الفاشل أولاً (حي، `live-db`):** على MySQL، ثم PostgreSQL: pool بخيارات الاتصال التي يبنيها `crates/bi-engine/src/mysql/session.rs` و`postgres/session.rs`، واستعلام عبر `sqlx` مباشرة (لا عبر الحارس، لأنه يمنع `SLEEP`) يتجاوز ثانية وفيه تعليق مميز `MIJHAR_LOG_MARKER`. السجل ملتقط بمستوى `trace` لكل المكتبات عبر `crates/bi-server/src/log_capture.rs` أو مثله في المحرك، والاختبار يتوقع غياب العلامة. سجّل في التقرير أنه فشل قبل الإصلاح.
2. **الإصلاح:** `log_statements(LevelFilter::Off)` و`log_slow_statements(LevelFilter::Off, ...)` على خيارات كل pool لقاعدة مشروع، في مكان بنائها الوحيد لكل محرك. pool قاعدة التطبيق (SQLite) لا يُمس.
3. **سجل الخادم باقٍ:** اختبار أن سطر نتيجة التشغيل الذي يكتبه الخادم بلا SQL ما زال يُكتب.

## الأداء
* خياران على الاتصال، بلا أثر على الاستعلام. يمس بناء الاتصال، فـ`just mem` قبل الإغلاق، وسجّل RSS.

## الملفات المسموح تعديلها
* `crates/bi-engine/src/mysql/session.rs` و`crates/bi-engine/src/postgres/session.rs` واختباراتهما الحية، و`crates/bi-server/src/log_capture.rs` إن لزم للاختبار.
* `docs/reports/sec-sqlx-log.md`.

**الممنوع:** لا تغيير في مستوى السجل العام ولا في `tracing-subscriber`. لا تغيير في العقد. لا تقرأ `target/metabase-export` في مجلد `main`.

## الفحوص
* `export CARGO_TARGET_DIR="$PWD/target"`، و`just check` كاملاً.
* `just test-db` بـ`MYSQL_PORT=33533 MARIADB_PORT=33534 POSTGRES_PORT=33535 COMPOSE_PROJECT_NAME=mijhar-sec-sqlx-log`.
* `just mem` بـ`PORT=8204`، وMySQL مؤقتة على 33536 (حاوية `mijhar-sec-log-mem`). يُحذف `target/release` والحاويات بعده. لا تلمس 8080.

## الإغلاق
التقرير بالعربية في `docs/reports/sec-sqlx-log.md`: ما تغيّر، والاختبار قبل الإصلاح وبعده، وكل فحص، و**سطر: هل المشكلة في 1.0.x** (تحقق بـ`git show v1.0.2:`). ثم `git merge main`، ثم `just check`. **لا تنفّذ `--ff-only`:** المراجع يراجع الفرع ثم يدمجه.
