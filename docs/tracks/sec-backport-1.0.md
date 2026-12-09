# المسار: sec-backport-1.0

| | |
| --- | --- |
| المرحلة | إصلاحات الأمان للإصدار 1.0.3 (الخطة 2.27، بطلب المدير) |
| الفرع | `track/sec-backport-1.0`، من `release/1.0` لا من `main` |
| الـworktree | `../mijhar-wt/sec-backport-1.0` |
| يعتمد على | دمج `sec-csv-separator` في `main` |

## الهدف
بعد هذا المسار يحمل فرع 1.0 الإصلاحات الثلاثة التي تمس 1.0.x، بأقل تغيير يلزم ومع اختباراتها، ورقم الإصدار 1.0.3. المدير يدمجه في `release/1.0` وينشر.

**العقد:** الخطة 2.27 في `main`: القسم 7، البند 2 (وضع النصوص، و`sqlx` لا يسجّل نص الاستعلام)، والبند 8 (حماية CSV بعد كل فاصل). والتقارير `docs/reports/sec-session-mode.md` و`sec-sqlx-log.md` و`sec-csv-separator.md` في `main`. الإصلاحان الأول والثاني لا يمسان 1.0.x (حقول الاتصال وPostgreSQL جاءا بعده).

## الشرائح (اختبار فاشل أولاً في كل واحدة)
1. **وضع النصوص (MySQL وMariaDB وحدهما):** من `main`، ما يخص MySQL في `crates/bi-engine/src/mysql/session.rs`: قراءة `@@SESSION.sql_mode` مع `VERSION()`، وحذف `STRING_MODES` الثمانية، و`sql_mode` مع المهلة في `SET` واحد، و`SET SESSION TRANSACTION READ ONLY` مستقلاً. واختباراته الوحدوية والحية. لا PostgreSQL.
2. **سجل `sqlx`:** `log_statements(Off)` و`log_slow_statements(Off, ...)` في `connect_options`، واختباره الحي مع ما يلزمه من `log_probe` (ملف مستقل للاختبار وحده).
3. **CSV:** `push_field` و`is_formula_start` واختباراتهما كما في `main`.
4. **الإصدار:** `version = "1.0.3"` في `Cargo.toml`، و`Cargo.lock` تبعاً له وحده.

انقل الكود يدوياً من `main` (الملفات في 1.0 قريبة منه)، لا بـ`cherry-pick` لـcommits تمس PostgreSQL. شغّل كل اختبار جديد قبل نقل إصلاحه، وسجّل فشله.

## الأداء
* كما في `main`: الاتصال الجديد ثلاثة أوامر كما كان، ولا شيء مع كل استعلام، والـCSV مرور واحد بلا نسخة.

## الملفات المسموح تعديلها
* `crates/bi-engine/src/mysql/session.rs` و`crates/bi-engine/src/csv.rs` و`crates/bi-engine/src/lib.rs` (سطر `log_probe`) و`crates/bi-engine/src/log_probe.rs` (جديد).
* `Cargo.toml` (سطر الإصدار) و`Cargo.lock`.
* `docs/reports/sec-backport-1.0.md`.

**الممنوع:** لا ميزة ولا ملف آخر من الإصدار الثاني. لا دمج في `main` ولا في `release/1.0`، ولا push. لا تقرأ `target/metabase-export` في مجلد `main`.

## الفحوص
* `export CARGO_TARGET_DIR="$PWD/target"`، و`just check` كاملاً على هذا الفرع.
* `just test-db` بـ`MYSQL_PORT=33537 MARIADB_PORT=33538 COMPOSE_PROJECT_NAME=mijhar-sec-backport` (اقرأ `scripts/test-db.sh` في هذا الفرع، فقد يختلف عن `main`). لا تلمس 8080.

## الإغلاق
التقرير بالعربية في `docs/reports/sec-backport-1.0.md` على هذا الفرع: ما تغيّر، والاختبار قبل وبعد لكل إصلاح، وكل فحص. ثم commit و`git status --short` فارغ. **لا دمج:** المراجع يراجع ويرسل اسم الفرع وآخر commit للمدير.
