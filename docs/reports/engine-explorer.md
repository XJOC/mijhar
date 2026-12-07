# تقرير الإغلاق: مسار engine-explorer

**الحالة: الشرائح الثلاث منفذة ومختبرة على MySQL 8.4 وMariaDB 11.4، لكن المسار لم يُدمج في `main`.** سبب ذلك عائقان خارج حدود المسار، وتفصيلهما في قسم "عوائق الدمج". الفرع `track/engine-explorer` جاهز للدمج بـ`--ff-only` حين يُرفعان.

## عوائق الدمج (تحتاج المدير)
1. **أربعة رموز خطأ جديدة بلا ترجمة في `frontend/src/i18n/ar.json`.** قاعدة `error-codes` في `scripts/check-rules.sh` (أُضيفت في مسار web-errors) تُفشل `just check` لكل رمز في `error.rs` بلا مفتاح `errors.<code>`. الملف خارج حدود المسار، فلم أعدّله (AGENTS.md و-3). السطور المقترحة:
   ```json
   "errors.catalog_too_large": "في قاعدة بيانات المشروع جداول أو أعمدة أكثر مما يعرضه المستعرض، تواصل مع المسؤول",
   "errors.explorer_unknown_table": "الجدول غير موجود، ربما حُذف أو تغيّر اسمه",
   "errors.explorer_unknown_column": "العمود غير موجود في هذا الجدول",
   "errors.explorer_invalid_page": "رقم الصفحة أو حجمها خارج المسموح"
   ```
   مسار engine-fixes سيصطدم بالقاعدة نفسها، لأنه يضيف `template_variable_in_string`.
2. **`main` نفسه يفشل في `npm run typecheck`.** الـcommit `d8926d5` (web-errors) يستورد `frontend/src/api/session.ts`، والملف لم يُضَف إلى git قط. هو موجود غير متتبَّع في `../mijhar-wt/web-errors/frontend/src/api/session.ts`. كل مسار يدمج `main` سيفشل فحص الواجهة حتى يُضاف.

## ما تغيّر
* `crates/bi-engine/src/mysql/catalog.rs` (جديد): ثلاثة استعلامات على `INFORMATION_SCHEMA` (`TABLES` و`COLUMNS` و`KEY_COLUMN_USAGE`)، كلها مقيّدة بـ`TABLE_SCHEMA = ?`. القراءة صف صف بـ`fetch`، مع حد مكتوب: 1000 جدول، و20000 عمود، و5000 علاقة.
* `crates/bi-engine/src/explorer.rs` (جديد): أنواع الفهرس، وبناء SQL الصفحة والتصدير (دالة صافية)، والدوال العامة `schema` و`browse` و`export`.
* `crates/bi-engine/src/source.rs`: كل مشروع له مدخل فيه الـpool والفهرس مع وقت قراءته. الفهرس يُستعمل 60 ثانية، ثم يُحذف من الذاكرة عند أي طلب فهرس بعدها، ويزول مع `invalidate`. لكل pool رقم فتح، فلا يُحفظ فهرس قُرئ عبر pool أُبطل أثناء القراءة.
* `crates/bi-engine/src/mysql/read.rs`: استخراج `acquire` و`discard` ليستعملهما الفهرس، ومعامل `page_rows`: صف الصفحة الزائد يُقرأ ولا يُكتب، ومنه `has_next`. حلقة القراءة بقيت واحدة.
* `crates/bi-engine/src/executor.rs`: `finish` (بناء `Execution` وسطر السجل) في مكان واحد يستعمله `execute` والمستعرض، و`deadline` للمهلة نفسها، و`Fetched` (المخرج و`has_next`).
* `crates/bi-engine/src/error.rs` (إضافة فقط): `catalog_too_large` و`explorer_unknown_table` و`explorer_unknown_column` و`explorer_invalid_page`.
* `crates/bi-engine/src/lib.rs` و`crates/bi-engine/src/mysql/mod.rs` (إضافة فقط): تعريف الوحدتين.
* `crates/bi-engine/tests/live_explorer.rs` (جديد): 14 اختباراً حياً.
* `scripts/test-db.sh`: جدولا `customers` و`orders` (بينهما مفتاح أجنبي)، وview `customer_orders`، وجدول اسمه وعموده فيهما Backtick، وقاعدة `other_db` يرى المستخدم `reader` محتواها، والمستعرض لا يعرضها.
* `docs/reports/engine-explorer.md`: هذا التقرير.

## نتائج الفحوص
* **`just check`:** فشل. `check-rules` فشل بالمخالفات الأربع في العائق 1، و`npm run typecheck` فشل بالعائق 2. لم يظهر خطأ غيرهما.
* **`cargo fmt --all -- --check`:** نجح.
* **`cargo clippy --workspace --all-targets -- -D warnings`:** نجح، ونجح أيضاً مع `--features live-db` على `bi-engine`. **استثناء:** الـcommit الأوسط `b255406` (الشريحة 2) يفشل clippy بتحذير `dead_code`، لأن دوال البناء لا يستدعيها شيء حتى الشريحة 3. الـcommit الأخير نظيف.
* **`cargo test --workspace`:** نجح (109 في مكتبة المحرك، منها 14 لبناء الاستعلام).
* **`npm run lint` و`npm run build`:** لم يُشغَّلا، لأن `just check-web` يتوقف عند فشل `typecheck`.
* **`just test-db`:** نجح على MySQL 8.4 وMariaDB 11.4. في كل قاعدة: 119 اختباراً في المكتبة، و9 في `live_executor.rs`، و14 في `live_explorer.rs`.
* **`just mem 5` (macOS):** 10.0 MB بعد البدء، و10.3 MB بعد 100 طلب و5 ثوانٍ هدوء، والحد 50 MB. الفحص لا يمر بالمستعرض بعد، لأن الخادم لا يستدعيه حتى `server-explorer`.
* **الحجم:** `explorer.rs` فيه 310 أسطر قبل الاختبارات، و`source.rs` فيه 220. clippy يفرض حد الـ60 سطراً للدالة، ونجح.

## ما يستدعيه `server-explorer`
```rust
use bi_engine::explorer::{schema, browse, export, Catalog, Page, PageRequest,
    TableQuery, Sort, SortDirection, Search, Filter, MAX_PAGE_SIZE};

// GET /projects/:id/schema
pub async fn schema(sources: &Sources, limiter: &QueryLimiter, project: &ProjectSource)
    -> Result<Arc<Catalog>, EngineError>;

// GET /projects/:id/tables/:table/rows
pub async fn browse(sources: &Sources, limiter: &QueryLimiter, project: &ProjectSource,
    query: &TableQuery<'_>, page: PageRequest) -> Page;

// GET /projects/:id/tables/:table/export.csv
pub async fn export(sources: &Sources, limiter: &QueryLimiter, project: &ProjectSource,
    query: &TableQuery<'_>) -> Execution;
```
* **ربط المعاملات:** `page` إلى `PageRequest.number` (يبدأ من 1)، و`per_page` إلى `PageRequest.size` (من 1 إلى 200)، و`sort_by` مع `sort_dir` إلى `Sort`، و`search_col` مع `search` إلى `Search`، و`filter_col` مع `filter_val` إلى `Filter`. البحث بنص فارغ يُعامل كأنه لا بحث.
* **`Page`:** فيه `execution` (الشكل نفسه الذي يعيده `execute`، ويُكتب في `query_logs` كما هو) و`has_next`. جسم الاستجابة JSON بالشكل المعتاد `{"columns", "rows", "truncated"}`. كاتب JSON في `json.rs` خارج حدود المسار، فلا يحوي `has_next`. على الخادم أن يرسله بجانبه، في ترويسة أو غلاف، ويُكتب الشكل في القسم 8 قبل استعماله.
* **التصدير:** `Execution` بصيغة CSV. حالته `Truncated` حين يُقطع، فيرسل الخادم `X-Truncated` و`X-Row-Count` كما في تصدير البطاقة.
* **العدد الكلي التقريبي:** `Catalog::table(name)?.approx_rows`، من الفهرس نفسه.

## شكل الفهرس
```rust
pub struct Catalog { pub tables: Vec<Table> }        // مرتبة بالاسم؛ Catalog::table(name) بحث حرفي
pub struct Table {
    pub name: String,
    pub view: bool,                 // الـview تُتصفح كجدول
    pub approx_rows: Option<u64>,   // TABLE_ROWS؛ None للـview
    pub columns: Vec<Column>,       // بترتيب الجدول
    pub relations: Vec<Relation>,   // المفاتيح الأجنبية داخل القاعدة نفسها
}
pub struct Column { pub name: String, pub data_type: String /* "varchar" بلا حجم */,
                    pub nullable: bool, pub primary_key: bool }
pub struct Relation { pub column: String, pub ref_table: String, pub ref_column: String }
```
المحرك لا يعتمد على `serde`. الخادم يبني شكل JSON الخاص به من هذه الأنواع.

## ما تثبته الاختبارات
* **وحدة (بلا قاعدة):** جدول أو عمود خارج الفهرس، في الفرز أو البحث أو الفلتر، يُرفض برمز ثابت، ومنه اختلاف حالة الأحرف. الـBacktick يُضاعف. الحجم 201 والصفر والصفحة 0 وتجاوز الإزاحة كلها مرفوضة. `%` و`_` و`!` في البحث تُهرَّب. الترتيب الافتراضي بالمفتاح الأساسي، والمركّب بكل أعمدته. `LIMIT` يساوي الحجم زائد واحد. قيمة الفلتر لا تدخل نص SQL. التصدير بلا `OFFSET`.
* **حية:** الفهرس يعرض جداول قاعدة المشروع وحدها، والـview فيه بلا عدد، والأعمدة بترتيبها ونوعها ومفتاحها، والعلاقة `orders.customer_id` تشير إلى `customers.id`. تغيير اسم القاعدة وحده يعرض `other_db`. الفهرس نسخة واحدة حتى الإبطال. صفحتان متتاليتان بلا تكرار، وآخر صفحة بلا `has_next`. صفحة لها تالية تُبقي الاتصال نفسه في الـpool (`CONNECTION_ID()` لا يتغير). البحث بـ`%` و`_` حرفي، ويعمل على النص العربي. فلتر المساواة على عمود العلاقة ثم القفز إلى `customers`. التصدير المقطوع عند `max_rows = 25` يعلّم `truncated`، والـpool يعمل بعده.

## الافتراضات
1. **البحث بـ`LIKE ? ESCAPE '!'`** لا بـ`\` الافتراضية، لأن معنى `\` يتغير مع `NO_BACKSLASH_ESCAPES` في `sql_mode`.
2. **الفرز يضيف المفتاح الأساسي بعد عمود المستخدم** لتثبت الصفحات حين تتساوى القيم. الجدول بلا مفتاح أساسي، ومنه الـview، لا ترتيب ثابتاً له بلا فرز من المستخدم.
3. **`LIMIT` و`OFFSET` مربوطان** (`?`) لا مكتوبان في النص، فيبقى نص الاستعلام واحداً بين الصفحات ويُعاد استعماله من كاش الجمل.
4. **التصدير يطلب `max_rows + 1` صفاً** فيتوقف الخادم بعد الصف الزائد. ما زال الاتصال يُغلق عند القطع كما في `execute`.
5. **فهرس أكبر من الحدود يُرفض كاملاً** (`catalog_too_large`) ولا يُعرض جزء منه، حتى لا تختفي جداول دون أن يُعلَم.
6. **`DATA_TYPE` لا `COLUMN_TYPE`:** الأول قصير ومحدود، والثاني قد يحوي قائمة `ENUM` طويلة.
7. **العلاقة المركبة** (مفتاح أجنبي من عمودين) تظهر علاقتين منفصلتين، والقفز عبر واحدة منهما مساواة على عمود واحد.
8. **الفهرس يأخذ مكاناً في حد التزامن** (`QueryLimiter`) كأي استعلام، حتى حين يُقرأ من الذاكرة.
9. **`has_next` يكون `false` حين تُقطع الصفحة** بـ`max_rows` أو `max_bytes` قبل آخرها، لأن القراءة توقفت قبل أن تعرف. الحالة حينها `truncated`.
10. **الفهرس المنتهي يبقى في الذاكرة** حتى أول طلب فهرس بعده، لأي مشروع. أقصاه نحو 2 MB لكل مشروع.

## أسئلة مفتوحة وأمور للمدير
1. العائقان أعلاه: ترجمات `ar.json`، و`session.ts` غير المتتبَّع.
2. **مجلد `target` المشترك بين الـworktrees لا يصلح لمسارين في الـcrate نفسه.** أسماء ملفات البناء متطابقة في الـworktrees، فاستعمل cargo مكتبة `bi-engine` التي بناها مسار engine-fixes (الخطأ: `unresolved import bi_engine::explorer`). عملتُ بـ`CARGO_TARGET_DIR=<worktree>/target`، ويُحذف مع الـworktree.
3. **`just test-db` لا يعمل من مسارين في الوقت نفسه:** اسم مشروع compose والمنافذ ثابتة، وكان مسار engine-fixes يشغّل الحاويتين. شغّلته بـ`COMPOSE_PROJECT_NAME=mijhar-test-explorer MYSQL_PORT=33071 MARIADB_PORT=33072`. قد يستحق ذلك سطراً في `test-db.sh` أو في ملفات المسارات.
4. **شكل `has_next` في الـAPI** (ترويسة أم غلاف JSON) قرار لـ`server-explorer` يُكتب في القسم 8.
5. **صلاحية `reader` على قواعد أخرى:** الفهرس لا يعرضها، لكن المستعرض لا يبني إلا `SELECT` على جدول من الفهرس، فلا طريق إليها من هنا. حدّها الحقيقي يبقى `GRANT` كما في القسم 7.
