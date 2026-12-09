# تقرير إغلاق: sec-backport-1.0

نقل إصلاحات الأمان الثلاثة التي تمس 1.0.x من `main` إلى فرع `track/sec-backport-1.0` (من `release/1.0` عند v1.0.2)، ورقم الإصدار 1.0.3. النقل يدوي ولا cherry-pick، ولا شيء من PostgreSQL.

## ما تغيّر

* `crates/bi-engine/src/csv.rs`: `is_formula_start` جديدة، و`push_field` تحمي الصيغة بعد `;` و`\n` و`\r` بمرور واحد على البايتات بلا نسخة، مع خمسة اختبارات وحدة جديدة.
* `crates/bi-engine/src/mysql/session.rs`: `prepare` تقرأ `VERSION()` و`@@SESSION.sql_mode` معاً، و`STRING_MODES` (ثمانية) و`without_string_modes` و`mode_and_timeout`، و`SET SESSION sql_mode = '...', max_*_time = N` واحد، و`SET SESSION TRANSACTION READ ONLY` مستقل. و`connect_options` تستدعي `disable_statement_logging()`. اختبارات وحدة وسبعة اختبارات حية للوضع، واختباران حيان للسجل.
* `crates/bi-engine/src/log_probe.rs` (جديد): ملتقط `tracing` و`run_logged` للاختبار الحي وحده.
* `crates/bi-engine/src/lib.rs`: سطر `mod log_probe;` تحت `#[cfg(all(test, feature = "live-db"))]`.
* `Cargo.toml` و`Cargo.lock`: الإصدار 1.0.3. فرق القفل أربعة أسطر `version` للحزم الأربع فقط.
* `docs/reports/sec-backport-1.0.md`: هذا التقرير.

## الاختبار قبل الإصلاح وبعده

**CSV** (`cargo test -p bi-engine csv`). قبل: 4 فاشلة من 17.
```
formula_after_a_semicolon_is_guarded: left: "a;=x\r\n"  right: "a;'=x\r\n"
formula_after_a_line_break_is_guarded: left: "\"a\n=x\"\r\n"  right: "\"a\n'=x\"\r\n"
```
وفشل معهما `only_the_character_after_each_break_is_guarded` و`column_names_guard_formulas_after_separators`. بعد: 17 من 17 ناجحة.

**وضع النصوص** (على MySQL 8، فاشلة 3 من 7 قبل الإصلاح):
```
sql_mode after prepare, from `STRICT_TRANS_TABLES,ANSI`: REAL_AS_FLOAT,PIPES_AS_CONCAT,ANSI_QUOTES,IGNORE_SPACE,ONLY_FULL_GROUP_BY,ANSI,STRICT_TRANS_TABLES
sql_mode after prepare, from `STRICT_TRANS_TABLES,ANSI_QUOTES`: ANSI_QUOTES,STRICT_TRANS_TABLES
sql_mode after prepare, from `STRICT_TRANS_TABLES,NO_BACKSLASH_ESCAPES`: NO_BACKSLASH_ESCAPES,STRICT_TRANS_TABLES
```
بعد الإصلاح نجحت السبعة على MySQL 8 وMariaDB 11، وخرج MariaDB لـ`ORACLE` و`MSSQL` و`POSTGRESQL` و`DB2` و`MAXDB` بلا `ANSI_QUOTES`. لم أسجّل فشل حالات MariaDB المركّبة قبل الإصلاح، لأن السكربت يتوقف عند أول فشل في MySQL (وهذه الحالات تُتخطى على MySQL أصلاً).

**سجل sqlx** (MySQL 8، فشل الاثنان قبل الإصلاح):
```
WARN sqlx::query: message=slow statement: execution time exceeded alert threshold ... db.statement="\n\nSELECT /* MIJHAR_LOG_MARKER */ SLEEP(1.2)\n" ... slow_threshold=1s
DEBUG sqlx::query: ... db.statement="\n\nSELECT /* MIJHAR_LOG_MARKER */ n FROM numbers WHERE n <= 3\n" rows_returned=3
INFO bi_engine::executor: message=query finished project_id=7 status="ok" rows=3
```
بعد الإصلاح: `log of the slow statement: ""` ونجح الاختباران على MySQL 8 وMariaDB 11، وسطر `query finished` ما زال يُكتب بلا العلامة. الاختبار البطيء يشغّل أولاً خيارات `sqlx` الافتراضية ويشترط ظهور العلامة (الشاهد)، فلا يمرّ التقاط فارغ.

## الفحوص

* `cargo fmt --all -- --check` و`cargo clippy --workspace --all-targets -- -D warnings` و`cargo test --workspace` (500 اختباراً) و`npm run typecheck` و`npm run lint` و`npm run test` (336) و`npm run build` وفحوص القواعد: نجح كله عبر `just check` (خرج 0).
* `just test-db` (`MYSQL_PORT=33537 MARIADB_PORT=33538 COMPOSE_PROJECT_NAME=mijhar-sec-backport`): نجح كاملاً على MySQL 8 وMariaDB 11 (149 اختباراً في المحرك لكل منهما، و202 في الخادم). الحاويات حُذفت.
* لم يُشغَّل: `just mem` (لا يمس هذا النقل مسار الاستعلام إلا بأمر `SET` واحد بدل اثنين لكل اتصال جديد، ولم يُطلب في ملف المسار). المنفذ 8080 لم يُلمس.

## ما كيّفته من main ولماذا

* `csv.rs`: حذفت سطر `Cell::Date | Cell::DateTime` في `cell()` لأنه غير موجود في 1.0 (التواريخ نصوص هناك)، وأعدت تسمية اختبار `separators_in_numbers_and_dates_are_left_alone` إلى `separators_in_numbers_are_left_alone` ببدل `Cell::Date` بـ`Cell::Decimal`.
* `session.rs`: في `main` الخيارات تُبنى في `tuned` (للرابط وللحقول)، وفي 1.0 في `connect_options` فقط (لا `field_options`)، فوضعت `disable_statement_logging()` فيها. و`disable_statement_logging()` في `sqlx` 0.9.1 تساوي `log_statements(Off)` ثم `log_slow_statements(Off, ...)`. لا شيء من PostgreSQL.
* `log_probe.rs`: `ProjectSource` في 1.0 فيه `env_url_key: String` بدل `connection: Connection::EnvUrl(..)` ولا يوجد `Connection`، فعدّلت `run_logged` وسطر `use` فقط. ولا اختبار PostgreSQL.
* لم تحتج الشرائح إلى أي ملف خارج القائمة المسموحة.

## افتراضات وأسئلة مفتوحة

* أوضاع MariaDB المركّبة (`ORACLE` وأخواتها) تُحذف من جلسات مِجهَر كما في `main`؛ هذا تقدير موثّق في `sec-session-mode.md`.
* `target/` باقٍ للمراجع ولم ينفَّذ أي دمج.
