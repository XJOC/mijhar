# المسار: sec-pg-functions

| | |
| --- | --- |
| المرحلة | الإصدار الثاني، إصلاحات مراجعة الأمان، الثاني من خمسة (الخطة 2.27) |
| الفرع | `track/sec-pg-functions` |
| الـworktree | `../mijhar-wt/sec-pg-functions` |
| يعتمد على | `main` بعد دمج `sec-password-host` |
| بعده | `sec-session-mode` |

## الهدف
بعد هذا المسار يرفض الحارس في PostgreSQL كل دالة تُخرج صفوف جدول أو مخطط أو قاعدة يُسمّى بنص، وكل دالة تشغّل استعلاماً مكتوباً في نص.

**العقد:** `PROJECT_PLAN.md` القسم 7، البند 6، فقرة "دوال PostgreSQL التي تأخذ جدولاً أو استعلاماً نصاً (الخطة 2.27)". والمشكلة 2 في `docs/reports/security-review.md`. لا تغيّر العقد.

## الشرائح (اختبار فاشل أولاً في كل واحدة)
1. **الاختبار الفاشل أولاً:** في `crates/bi-engine/src/guard.rs`، داخل `mod tests::postgres`، اختبار `rejects_functions_that_read_a_table_by_name_or_run_sql_text` يمرر كل اسم في العقد بشكله العادي، ومؤهلاً بـ`pg_catalog.`، وبحروف كبيرة بلا علامات تنصيص، وفي `FROM` كدالة جدول، ويتوقع `SqlForbiddenFunction`. سجّل في التقرير أنه فشل قبل الإصلاح (المراجعة وجدت الأربعة الأولى تُقبل).
2. **الإصلاح:** في `crates/bi-engine/src/postgres/dialect.rs` وحده: البادئات في `FORBIDDEN_PREFIXES`، و`ts_stat` و`ts_rewrite` في `SQL_RUNNERS`. إن وجدت أن الاسم المؤهل لا يصل إلى `is_forbidden_function` بآخر جزء منه، فأصلح ذلك في `guard.rs::check_function` في المكان نفسه.
3. **مراجعة القائمة:** اقرأ دوال PostgreSQL 17 التي تأخذ `regclass` أو نص استعلام. ما يُخرج صفوفاً أو يشغّل SQL يُضاف بالقاعدة نفسها ويُذكر في التقرير. ما يُخرج وصفاً فقط (حجم جدول، تعريف view) يُذكر في التقرير ولا يُضاف، لأن العقد لم يطلبه.
4. **اختبار لا يرفض ما هو صحيح:** `SELECT xmlelement(...)` و`to_tsvector` و`ts_rank` على جدول المشروع تبقى مقبولة.

## الأداء
* الفحص مقارنة أسماء في قائمة ثابتة، بلا ذاكرة ولا استعلام إضافي.
* يمس مسار الاستعلام (الحارس)، فـ`just mem` قبل الإغلاق (AGENTS.md هـ-4)، بـ`MEM_KIND=postgres` إن أمكن، وسجّل RSS.

## الملفات المسموح تعديلها
* `crates/bi-engine/src/postgres/dialect.rs`، و`crates/bi-engine/src/guard.rs` (الاختبارات، وإصلاح الاسم المؤهل إن لزم).
* `docs/reports/sec-pg-functions.md`.

**الممنوع:** لا Regex لفحص SQL. لا تغيير في العقد. لا تقرأ `target/metabase-export` في مجلد `main`.

## الفحوص
* `export CARGO_TARGET_DIR="$PWD/target"`، و`just check` كاملاً.
* `just test-db` بـ`MYSQL_PORT=33533 MARIADB_PORT=33534 POSTGRES_PORT=33535 COMPOSE_PROJECT_NAME=mijhar-sec-pg-functions`.
* `just mem` بـ`PORT=8202`، وقاعدة مؤقتة على 33536 (حاوية `mijhar-sec-pg-mem`). يُحذف `target/release` والحاويات بعده. لا تلمس 8080.

## الإغلاق
التقرير بالعربية في `docs/reports/sec-pg-functions.md`: ما تغيّر، والاختبار قبل الإصلاح وبعده، وكل فحص، والدوال التي راجعتها، و**سطر: هل المشكلة في 1.0.x** (PostgreSQL دخل في الخطة 2.21؛ تحقق بـ`git show v1.0.2:`). ثم `git merge main`، ثم `just check`. **لا تنفّذ `--ff-only`:** المراجع يراجع الفرع ثم يدمجه.
