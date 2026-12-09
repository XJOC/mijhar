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
