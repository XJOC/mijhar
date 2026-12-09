# المسار: engine-postgres

| | |
| --- | --- |
| المرحلة | الإصدار الثاني، قواعد البيانات: PostgreSQL (الخطة 2.21) |
| الفرع | `track/engine-postgres` |
| الـworktree | `../mijhar-wt/engine-postgres` |
| يعتمد على | `main` بعد commit الخطة 2.21 |
| يعمل بالتوازي مع | `server-password` (Rust) و`design-setup` و`web-drill-filter` |

## الهدف
مشروع نوعه `postgres` يعمل كمشروع MySQL: بطاقات، وفلاتر، وتصدير، ومستعرض جداول، بالحارس والحدود والكاش نفسها.

**العقد:** `PROJECT_PLAN.md` القسم 10، بعد v1، البند 2 (PostgreSQL) بكل فروعه، وجدول "في الإصدار 2.21: PostgreSQL والنقر على الرسم" في القسم 0، والقسم 7 (نموذج الأمان) كما يُطبَّق على MySQL اليوم. لا تغيّر العقد.

## الشرائح (اختبار فاشل أولاً في كل واحدة)
1. **التصميم قبل الكود:** اقرأ `crates/bi-engine/src/mysql/` و`source.rs` و`guard.rs` و`template.rs` و`executor.rs` و`explorer.rs`، واكتب في أول التقرير أين يتفرع السلوك بحسب النوع اليوم وأين ستضيف الفرع. فرع واحد لكل مسؤولية (`match` على `SourceKind`)، ولا trait بتطبيقين إن كفى `enum` (AGENTS.md أ-1). ما يشترك فيه المحركان يبقى في مكان واحد.
2. **الجلسة والـpool:** مجلد `crates/bi-engine/src/postgres/` بجانب `mysql/`. عند فتح كل اتصال: `default_transaction_read_only = on`، و`statement_timeout` من `query_timeout_ms` (الخادم يقتل الاستعلام)، و`search_path` إلى المخطط المسموح. الحدود نفسها (`max_connections` و`max_rows` و`max_bytes`)، والقراءة صفاً صفاً إلى مخزن الإخراج كما في MySQL، بلا `fetch_all`.
3. **الأنواع:** `int2/4/8` و`numeric` (نصاً بخاناته كما `DECIMAL`) و`float4/8` و`bool` و`text/varchar/char` و`date` و`timestamp` و`timestamptz` و`interval` و`uuid` و`json/jsonb` والمصفوفات و`bytea` و`NULL`. اختبار صريح لكل نوع على PostgreSQL حقيقي.
4. **القالب:** متغيرات الفلاتر تُربط بـ`$1, $2…` بدل `?`. الكتل الاختيارية `[[ ]]` والتحويلات كما هي.
5. **الحارس:** `PostgreSqlDialect` في `sqlparser`، والقواعد نفسها (SELECT واحد، لا تعدد، لا INTO، لا قفل)، ويرفض `pg_sleep` و`pg_read_file` و`pg_ls_dir` و`lo_import` و`dblink` وكل `pg_read_*` و`pg_*file*`، ومخططاً غير المسموح للمشروع. أسماء بين `"..."` ونصوص `$$...$$` و`E'...'` في اختبارات الحارس.
6. **المستعرض:** الجداول والأعمدة والعلاقات من `information_schema` و`pg_catalog` للمخطط المسموح، والعدد التقريبي من `pg_class.reltuples`، والتصفح والفرز والبحث بالقواعد نفسها.
7. **الخادم:** `POST/PUT /admin/projects` يقبل `kind = "postgres"`. `db_name` في postgres هو اسم المخطط (schema) المسموح، والرابط في `env_url_key` بصيغة `postgres://`. زر اختبار الاتصال يعمل للنوعين.
8. **الذاكرة:** `just mem` بقاعدة MySQL كما هو، ثم مرة بمشروع postgres (أضف إلى سكربتات الذاكرة ما يلزم لذلك، بأقل تغيير)، وسجّل RSS للاثنين.

## الملفات المسموح تعديلها
* `crates/bi-engine/**`، و`crates/bi-server/src/routes/admin/projects*` و`crates/bi-server/src/query/**` إن لزم الفرع، واختباراتها.
* `Cargo.toml` في الجذر: إضافة `"postgres"` إلى ميزات سطر `sqlx` الموجود فقط (القسم 3 أذن بها)، و`Cargo.lock`.
* `crates/bi-store/migrations/` لا تُلمس: `kind` يقبل `postgres` منذ `001_init.sql`.
* `scripts/test-db.compose.yml` و`scripts/test-db.sh`: خدمة `postgres:17` ثالثة (منفذ `POSTGRES_PORT`، افتراضيه 33063)، و`scripts/mem-*.sh` بأقل تغيير.
* `frontend/src/` : خيار `postgres` في قائمة النوع بنموذج المشروع فقط، و`ar.json` و`en.json` لنصه.
* `docs/deploy/install.md`: سطر عن رابط PostgreSQL ومستخدم القراءة له (`GRANT USAGE` و`SELECT`).
* `docs/reports/engine-postgres.md`.

**الممنوع:** لا تلمس `crates/bi-server/src/auth/**` ولا `routes/admin/users*` (مسار `server-password` يعدّلها). لا مكتبة جديدة.

## الفحوص
* `just check` كاملاً (`export CARGO_TARGET_DIR="$PWD/target"`).
* `just test-db` بالقواعد الثلاث: `MYSQL_PORT=33471 MARIADB_PORT=33472 POSTGRES_PORT=33473`.
* `just mem` بقاعدة MySQL مؤقتة على 33474 وPostgreSQL على 33475، بحاويات أسماؤها تبدأ بـ`mijhar-pg-`، وتُحذف بعده مع `target/release`.

## الإغلاق
كما في `AGENTS.md` البند و: دمج `main`، ثم `just check`، ثم `--ff-only`، ثم حذف `target/` وحاوياتك، والتقرير بالعربية في `docs/reports/engine-postgres.md` قبل الدمج.
