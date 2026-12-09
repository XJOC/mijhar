# تقرير: engine-postgres

## 1. نقاط التفرع بحسب النوع (قبل أي كود)

القاعدة: `match` على `SourceKind` في مكان واحد لكل مسؤولية، بلا trait. ما يشترك فيه المحركان يبقى واحداً (الحدود، والكاش، والمحدِّد `QueryLimiter`، ومخزن الإخراج `Writer`، والكتّاب JSON وCSV، والكتالوج `Catalog`).

| المسؤولية | اليوم | ما سيُضاف |
| --- | --- | --- |
| `source.rs`: `SourceKind` و`Pool` و`open` و`Pool::read` و`Pool::catalog` و`Pool::close` | variant واحد `MySql` | variant `Postgres` في الثلاثة، ودالة `SourceKind::from_name("postgres")` |
| الجلسة: `mysql/session.rs` | `SET SESSION TRANSACTION READ ONLY` ومتغير المهلة | `postgres/session.rs`: `default_transaction_read_only` و`statement_timeout` و`search_path` عبر `set_config` بقيم مربوطة |
| القراءة صفاً صفاً: `mysql/read.rs` | `prepare` ثم `fetch` إلى `Writer` | `postgres/read.rs` بالبنية نفسها، والربط بـ`PgArguments` |
| الأنواع: `mysql/types.rs` | `with_cell` يحوّل القيمة إلى `Cell` | `postgres/types.rs` يفكّ الصيغة الثنائية يدوياً |
| `template.rs` | `MARKER = "?"`، والقفز فوق `'` و`"` و`` ` `` والشرطة المزدوجة و`#` و`/* */`، والشرطة المائلة تهرب داخل النصوص | علامة `$n` تُرقَّم من طول `binds` وقت الكتابة (فالكتلة الاختيارية المحذوفة لا تترك ثغرة)، والقفز فوق `$$..$$` و`$tag$..$tag$` و`E'..'` والتعليقات المتداخلة، وبلا `#` ولا backtick |
| `guard.rs` و`mysql/dialect.rs` | `MySqlDialect`، والدوال الممنوعة، وتعليق `/*M!` | `postgres/dialect.rs`: `PostgreSqlDialect` والدوال الممنوعة، والمقارنة بعد طيّ الأحرف كما يطويها PostgreSQL (غير المقتبس يصغَّر)، والمخطط بدل القاعدة، ورفض `pg_*` غير المؤهل، ومنع الدوال في `FROM` |
| `explorer.rs` (`build`/`quote`/`escape_like`) | backtick و`LIKE ? ESCAPE '!'` و`LIMIT ? OFFSET ?` | اقتباس `"` و`$n` و`ILIKE` على `CAST(col AS text)` والمساواة على النص نفسه |
| `executor.rs` (`run`) | `render` ثم `guard::check` | تمرير `project.kind` للاثنين |
| `mysql/catalog.rs` | `information_schema` | `postgres/catalog.rs` من `pg_catalog` للمخطط المسموح، و`reltuples` للعدد التقريبي |
| الخادم: `routes/admin/projects.rs` | يقبل ما يقبله `SourceKind::from_name` | لا تغيير سوى اختباره (يقبل postgres تلقائياً) |
| `query::test_connection` | `SELECT 1` عبر المحرك | يعمل للنوعين دون تغيير |

## 2. ما تغيّر ملفاً ملفاً

* `crates/bi-engine/Cargo.toml`: ميزة `postgres` في `sqlx`، وميزة الاختبار `live-postgres`.
* `crates/bi-engine/src/source.rs`: `SourceKind::Postgres` و`Pool::Postgres`، وفتح الـpool بمخطط المشروع.
* `crates/bi-engine/src/template.rs`: `render_for(sql, vars, kind)` بعلامات `$n`، والقفز فوق `$$..$$` و`E'..'` والتعليقات المتداخلة، وبلا `#` ولا backtick في PostgreSQL. `render` بقي لـMySQL لأن `tools/metabase-import` (خارج ملفاتي) يستعمله.
* `crates/bi-engine/src/guard.rs`: `check_for(sql, db, kind)` (و`check` لـMySQL للسبب نفسه)، وطيّ الأحرف كما يفعل PostgreSQL، ورفض المخطط الأجنبي و`pg_*` غير المؤهل والدوال في `FROM`.
* `crates/bi-engine/src/executor.rs`، `explorer.rs`: تمرير `kind`؛ اقتباس `"` و`$n` و`ILIKE` على `CAST(col AS text)`، والمساواة بتحويل القيمة إلى نوع العمود من الكتالوج.
* `crates/bi-engine/src/postgres/{mod,dialect,session,read,catalog,types}.rs`: الجلسة (`default_transaction_read_only` و`statement_timeout` و`search_path` عبر `set_config` بقيم مربوطة)، والقراءة صفاً صفاً بأنواع معلنة للمعاملات، والكتالوج من `pg_catalog` (يستثني ما لا يملك المستخدم `SELECT` عليه)، وفك الصيغة الثنائية يدوياً لكل نوع.
* `crates/bi-engine/tests/live_postgres.rs`، `live_postgres_explorer.rs`: اختبارات حية.
* `crates/bi-server/src/routes/admin/projects.rs`: اختبار قبول `postgres` (لا تغيير في الشيفرة).
* `scripts/test-db.compose.yml`، `test-db.sh`: خدمة `postgres:17` وبذرة ومستخدما `reader` و`writer`.
* `scripts/mem-load.sh`، `mem-check.sh`، `mem-seed.postgres.sql`: `MEM_KIND` و`MEM_DB_NAME` وبذرة PostgreSQL.
* `frontend/src/features/admin/projects/ProjectForm.tsx`، `i18n/ar.json`، `en.json`: قائمة نوع المشروع، وتسمية الحقل "اسم المخطط" عند postgres.
* `docs/deploy/install.md`: فقرة رابط PostgreSQL وصلاحياته.

## 3. نتائج الفحوص

* `just test-db` بالقواعد الثلاث (33471/33472/33473): نجح كاملاً عبر السكربت (MySQL 8 وMariaDB 11 وPostgreSQL 17)، ونفّذته بعد آخر تعديل.
* `just mem` (macOS، هدوء 20 ثانية، اتجاه فقط لا حد رسمي): MySQL ذروة 59.4 MB بعد الحمل و11.7 MB بعد الهدوء؛ PostgreSQL ذروة 42.5 MB و11.1 MB. الاثنان OK. زمن الدفعة 3 ثوانٍ لـMySQL و13 لـPostgreSQL (إعادة الاتصال بعد القطع أغلى).
* `mem-linux.sh` لم يُعدَّل ولم يُشغَّل لـPostgreSQL.
* `just check` كاملاً (قواعد، fmt، clippy، اختبارات Rust، typecheck وlint واختبارات الواجهة وbuild): نجح بعد دمج `main`.
* `crates/bi-engine/src/postgres/temporal.rs`: التواريخ والأوقات في ملف مستقل لأن `check-rules` يحدّ الملف بـ350 سطراً.

## 4. الافتراضات والأسئلة المفتوحة

* `timestamptz` يُكتب بالتوقيت العالمي (`Z` في JSON و`+00` في CSV).
* أنواع غير معروفة (`money`, `bit`, النطاقات...) تفشل بـ`column_unreadable` وعلاجها `::text` في الاستعلام؛ المصفوفات تُكتب نصاً `{1,2}`.
* متغير فلتر نصي لا يُقارن بعمود رقمي في PostgreSQL (النوع المعلن text)؛ استعمل نوع الفلتر المناسب.
* `bytea` يُحوَّل إلى hex كاملاً بلا حد خاص (الصف أصلاً في الذاكرة).
