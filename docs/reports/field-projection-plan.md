# خطة اختبار إسقاط حقول المستعرض في مجهر ٢٫١١

**القرار الحالي هو إبقاء «محدّد» مغلقًا.** المرحلة الرابعة في [الخطة](../../PROJECT_PLAN.md) §§٦، ٧ بند ١٩، ١٠ تختبر التصفح فقط بعد إغلاق التسليم. يلزم دليل مستقل على MySQL وMariaDB، ورفض التفعيل على PostgreSQL وSQLite وفق [العقد وحالات القبول](../design/field-access.md#acceptance) ٣–٧ و١٢ و١٥ و١٦. لا تغيير على «الكل» المؤهّل أو التصفح القديم لمصدر بلا علامة. هذا تدقيق ساكن وخطة اختبارات مستقبلية. لم تُشغّل قواعد أو اختبارات ولم تُضف واجهات.

## أين ينقطع الإثبات اليوم؟

المسارات التالية تحت `crates/bi-engine/src/` للمحرك و`crates/bi-server/src/` للخادم.

| الموضع المقروء | ما يثبته الكود وأثره |
| --- | --- |
| `crates/bi-store/src/repos/permissions.rs::for_user_in` و`routes/explorer/mod.rs::used_project` | يقرأ المخزن حالة المصدر مستقلّة، ولا يعيد في منح القاعدة المحمية إلا `all` صالحًا. لا تصل قائمة إلى المستعرض. إضافة المحدّد إلى `UserPermissions.databases` قد تفتح مستهلكين آخرين. يلزم قرار تصفح منفصل. |
| `routes/explorer/params.rs::TableParams::query` و`explorer.rs::{page_sql,export_sql,build,order_by}` | يفحص الأول اكتمال كل زوج. يطابق المحرك الأسماء حرفيًا ويربط القيم، لكنه يتجاوز فحص عمود البحث عند النص الفارغ ويختار النجمة ويضيف كل أعلام المفتاح. حذف الأعمدة من نسخة جدول وحده يترك جزءًا من مفتاح مركب. |
| `explorer.rs::run` و`source.rs::{Sources,Pool}` | بعد خانة المحرك يستدعي `sources.catalog` ثم `pool.read`. الفهرس `Arc<Catalog>` مخبأ لدقيقة، ومدخل المجمع بمفتاح المشروع. يضبط `open` القاعدة من `ProjectSource.db_name`، ولا يحمل هذا النوع مراجعة المصدر. |
| `mysql/catalog.rs::{load,read_catalog}` و`mysql/read.rs::{read,read_rows}` | اقتناءان منفصلان حتى عند إخفاق الكاش. يحوّل الأول `TABLE_TYPE == "VIEW"` إلى علم ويقرأ `DATA_TYPE` و`COLUMN_KEY` دون دليل ظهور العمود أو توليده أو نوعه الكامل. الثاني يحضّر ويعطي الأسماء إلى `Sink::writer` قبل أول صف، بلا مقارنة بقائمة متوقعة. |
| `mysql/session.rs::{tuned,prepare}` و`mysql/types.rs::{kind,with_cell}` | جلسة قراءة ومهلة بحسب النسخة وكاش عبارات. لا يظهر تثبيت لتعريف الجدول بين الفحص والجلب. تصنيف الخلايا يدمج أنواعًا في نص ويعامل BOOLEAN خصوصًا، فلا يصلح لإثبات تطابق النوع. |
| `routes/explorer/{schema,names}.rs` و`routes/search/tables.rs` | يمرّر `SchemaBody::from` التقدير والعلاقات. تجلب `labels` التسميات من SQLite وحده. تستعمل `tables_of` الدالة `schema_unless_down` دون قائمة مستخدم. يلزم إسقاط مستقل قبل بناء كل مخرج. |

## حدود الربط المقترحة للاختبارات أولًا

واجهات اليوم في `explorer.rs` هي `schema(&Sources, &QueryLimiter, &ProjectSource) -> Result<Arc<Catalog>, EngineError>` و`browse(&Sources, &QueryLimiter, &ProjectSource, &TableQuery<'_>, PageRequest) -> Page` و`export(&Sources, &QueryLimiter, &ProjectSource, &TableQuery<'_>) -> Execution`، كلها async. يبقى هذا المسار للقديم والكامل. التواقيع الآتية **مقترحة** لتحديد مواضع الاختبار، بلا تغيير لبروتوكول العميل.

1. في `crates/bi-store/src/repos/permissions/selection.rs` اقترح `pub async fn selected_in(conn: &mut SqliteConnection, user_id: i64, project_id: i64) -> Result<Option<Selection>, StoreError>`. يحمل `Selection` حقلي `project_id: i64` و`source_revision: i64` من الحالة و`tables: Vec<SelectedTable>` من JSON مغلق في كل مستوى. لكل جدول `name: String` و`columns: Vec<SelectedColumn>` ولكل عمود `name: String` و`column_type: String` كامل من الفهرس. هذا شكل مقترح للتنسيق مع الحفظ قبل اعتماده. اختبر ٦٤ جدولًا و٥١٢ عمودًا إجمالًا و٦٤ KiB وعند كل حد زائد واحد، التكرار والفراغ والحقول الزائدة والتلف وغياب المنحة والتعليق وSQL. لا يُفسَّر `None` كإذن.
2. في `rbac/browse.rs` اقترح `pub(crate) enum BrowseScope { Full, Selected(Selection) }` و`pub(crate) async fn resolve(conn: &mut SqliteConnection, user: &User, project_id: i64) -> Result<BrowseScope, AppError>`. يمرر المستدعي معاملة محلية واحدة للمنح والحالة والنشاط والدور والمراجعة. يتحقق من الجلسة الحالية ويغلق المعاملة قبل انتظار المصدر. يرفض الغموض والمصدر المعلق حتى للمدير. لا يستعمل `ContentAccess` كمنحة أعمدة ولا يغيّر شروط المحتوى. لا يمرر JSON أو دورًا من العميل إلى المحرك.
3. في `explorer/selected.rs` يقترض الخادم السلاسل من الاختيار ويكوّن شرائح محدودة. هذه تواقيع Rust المستهدفة، وحامل الخانة هو ما ترجعه `QueryLimiter::acquire` بعد انتظارها مرة واحدة.

```rust
pub struct GrantColumn<'a> {
    pub name: &'a str,
    pub column_type: &'a str,
}
pub struct GrantTable<'a> {
    pub name: &'a str,
    pub columns: &'a [GrantColumn<'a>],
}
pub async fn schema(sources: &Sources, slot: &tokio::sync::SemaphorePermit<'_>,
    project: &ProjectSource, tables: &[GrantTable<'_>]) -> Result<Catalog, EngineError>;
pub async fn browse(sources: &Sources, slot: &tokio::sync::SemaphorePermit<'_>,
    project: &ProjectSource, table: &GrantTable<'_>, query: &TableQuery<'_>,
    page: PageRequest) -> Page;
pub async fn export(sources: &Sources, slot: &tokio::sync::SemaphorePermit<'_>,
    project: &ProjectSource, table: &GrantTable<'_>, query: &TableQuery<'_>) -> Execution;
```

يعيد المخطط فهرسًا مملوكًا جديدًا بلا تعديل المشترك. يثبت الخادم تطابق المشروع ومراجعته مع الاختيار قبل تحويله. بعد `execution_slot` ثم خانة المحرك أعد `BrowserAccess::recheck` مباشرة وقبل التنفيذ، بما يشمل المخطط والتسميات والبحث مع مهلة البحث. لا تعاود دخول `run` أو انتظار الخانة نفسها. احتفظ بـ`query::logged` و`hold` و`deliver` و`deliver_with_completion` للزيارة بعد نجاح الجسم فقط. لا يقبل المسار المقيد سوى `SourceKind::MySql` ومجمع مطابق.

4. في `mysql/projection.rs` و`mysql/read.rs` اختبر حدودًا داخلية كهذه. يستعمل التوقيع `sqlx::pool::PoolConnection<sqlx::MySql>` نفسه الذي تعيده `mysql::read::acquire`. النوع `tokio::time::Instant` للمهلة. يُحصر إنشاء الخطة واستعمالها داخل فترة تثبيت التعريف.

```rust
pub(crate) struct Projection {
    pub(crate) table: Table,
    pub(crate) column_types: Vec<String>,
}
pub(crate) async fn inspect(conn: &mut PoolConnection<MySql>, db: &str,
    grant: &GrantTable<'_>) -> Result<Projection, EngineError>;
pub(crate) fn check_description(plan: &Projection,
    columns: &[sqlx::mysql::MySqlColumn]) -> Result<(), EngineError>;
pub(crate) async fn read_projected(conn: &mut PoolConnection<MySql>,
    rendered: &Rendered, plan: &Projection, limits: Limits,
    sink: Sink<'_>, page_rows: Option<u64>) -> Result<Fetched, EngineError>;
```

داخل `explorer/selected.rs` اختبر `fn render(plan: &Projection, query: &TableQuery<'_>, page: Option<PageRequest>, project: &ProjectSource) -> Result<Rendered, EngineError>` حيث `None` للتصدير. تشترك الصيغ في مساعدات `dialect::{quote,marker}` والشروط والحدود القائمة. يمرّر المنفذ `Sink::Buffer(Format::Json)` أو `Sink::Buffer(Format::Csv)` ويعيد عبر `executor::finish`. يتشارك مع `read_rows` ربط `MySqlArguments` وحلقة الجلب و`types::with_cell`. لا تُرجع إسقاطًا قابلًا لإعادة الاستعمال في طلب آخر.

## اختبار ثبات القراءة على كل خادم

- افحص الجدول وكل أسماء الطلب مقابل الاختيار قبل لمس المصدر. طابق قاعدة الجلسة وهوية المصدر، ثم افحص وصفًا أوليًا محدودًا بالقاعدة والجدول بربط القيم وإعادة مطابقة البايتات في Rust. ارفض غير الأساسي والمحرك الخارجي والاسم الملتبس وأي حقل مختار خفي أو مولّد أو ناقص. لا تستنتج السماح من غياب كلمة VIEW. يلزم إثبات رؤية المفتاح كاملًا حتى مع صلاحيات فهرس جزئية.
- فرضية للاختبار الحي على جداول InnoDB المعتمدة فقط هي بدء معاملة قراءة صريحة ثم تثبيت تعريف الكائن بقفل بيانات وصفية يستمر حتى نهاية المعاملة. اختبر إن كان فتح الجدول بإسقاط ثابت خالٍ من الصفوف مثل `SELECT 1 FROM … LIMIT 0` يحقق ذلك بأمان. لا تستعمله على كائن مجهول، ولا تعتمد عليه إن أمكن استبدال الجدول بعرض يُقيّم تعبيرًا أو يصل لمصدر خارجي قبل التثبيت. عند تعذر ضمان هذه النافذة يلزم منع DDL بالتنسيق مع إدارة المصدر طوال القراءة أو إبقاء المسار مغلقًا. مجرد قراءة INFORMATION_SCHEMA أو بدء المعاملة لا يثبت القفل.
- أعد `inspect` بعد التثبيت على الاتصال نفسه، وافحص `TABLE_SCHEMA/TABLE_NAME/TABLE_TYPE/ENGINE` ثم `ORDINAL_POSITION/COLUMN_NAME/DATA_TYPE/COLUMN_TYPE/EXTRA/GENERATION_EXPRESSION` وأدلة المفتاح الكاملة بحسب ما يتيحه الإصدار. قارِن النوع المخزن حرفيًا بما فيه الإشارة والحجم والدقة. اختبر تغيّر الترميز والترتيب النصي، وحدّد مع الحفظ بياناتهما اللازمة إن لم يميزهما النوع. تعذر الدليل يمنع الجدول. لا تتوسع بإضافة حقل جديد ولا تقلص بصمت عند فقد مختار.
- حضّر SQL مؤهلًا بالقاعدة والجدول المقتبسين منفصلين. امنع الوصف القديم من كاش العبارات، واختبر تحضيرًا جديدًا بعد إفراغ الكاش على الاتصال المقترض. قبل إنشاء الكاتب قارن عدد وأسماء وترتيب وأنواع `Statement::columns()` عبر `Column::name/type_info` و`TypeInfo::name` بجدول توافق مثبت لكل خادم. اسم بروتوكول السائق قد يفقد الدقة، فلا يغني عن الفهرس المثبت. اختبر أيضًا `Row::columns()` قبل كتابة أي خلية، وارفض تناقضه. للنتيجة الفارغة يلزم وصف التحضير الحديث مع استمرار القفل عبر التنفيذ. إن لم يمكن إثباته فلا تسليم.
- مهلة واحدة من `executor::deadline` تشمل الاقتناء والفحص والتثبيت والتحضير والجلب وإنهاء المعاملة. لا تجمع صفوفًا. حافظ على حدود الفهرس الحالية ١٠٠٠ جدول و٢٠٠٠٠ عمود و٥٠٠٠ علاقة كحد أقصى للعمل، وعلى حدود الاختيار الأصغر للناتج. لا تعِد اتصالًا بمعاملة مفتوحة. اختبر الإلغاء بإسقاط المستقبل والمهلة والخطأ والقطع وفشل الإنهاء. ضمّن الإغلاق عند الإسقاط منذ الاقتناء إن لم يمكن ضمان الاسترجاع، واستعمل `discard` للقراءة غير المكتملة. يبقى القطع المشروع محدودًا ومعلّمًا بعد تحرير الاتصال بأمان. أي فشل إثبات يسقط المخزن كله.

### تجربة السباق المطلوبة مرتين

يستعمل الاختبار الحي قارئًا A بصلاحيات المنتج وكاتب بنية B مستقلًا على قاعدة مولدة فقط. ثبّت حواجز اختبار محلية داخل الوحدة تحت `cfg(test)` مع `live-db`، ولا تضف نقطة تحكم عامة. سجّل في ذاكرة الاختبار هوية `CONNECTION_ID()` عند التثبيت والفحص والتحضير وبعد استهلاك التدفق، وتتبّع تمرير نفس المرجع إلى `fetch` دون إصدار أمر موازٍ على تدفق مفتوح. استعمل مجمعًا يتسع لاتصالين لكشف إعادة الاقتناء، ثم أعد الاختبار بخانة واحدة لكشف التسريب. افصل عدادات الفهرس والتثبيت والتحضير وتنفيذ استعلام البيانات والكاتب والتسليم.

| توقيت B | الإثبات المطلوب من A |
| --- | --- |
| سخّن الفهرس والعبارة ثم غيّر النوع أو الاسم أو احذف الحقل أو استبدل الجدول بعرض قبل الطلب، ثم كرر بين الفحص الأول والتثبيت | منع قبل تنفيذ استعلام الصفوف على التعريف المتغير حتى مع نفس نص SQL وصفحة خالية. إضافة عمود فقط تبقي الإسقاط القديم. |
| بعد الفحص المثبت وقبل التحضير ثم بعد التحضير وقبل التنفيذ ثم أثناء الجلب | حاول ALTER وRENAME وDROP في تجارب منفصلة. أثبت انتظار B بدليل قفل من بيئة الاختبار أو انتهاء مهلة قفل محددة مع نجاح العملية بعد التحرير. تأخر زمني وحده لا يكفي. يسمح بناتج التعريف القديم المثبت فقط أو فشل مغلق. نجاح التبديل داخل المنطقة المحمية يفشل قبول آلية التثبيت. |
| بعد نهاية A وعند إلغائه أو بلوغ الحد أو المهلة | يتمكن B من التغيير ولا يرث الطلب التالي قفلًا أو نتائج معلقة. يرفض الطلب التالي التعريف المتغير حتى لو ظل كاش الفهرس دافئًا. |
| استبدال مطابق للاسم والنوع أو تغيير هدف الاتصال | المطابقة وحدها عاجزة عن كشف الأصل البديل. اختبر التعليق المسبق وإبطال المجمع والفهرس عبر `Sources::invalidate` وتغيير `source_revision` وإعادة الإقرار، ورفض المراجعة القديمة حتى للمدير. دون ضبط تغييرات الأصل لا تفعيل. |

## حالات الاختبار ومقياس النجاح

- **وحدات بلا محرك.** كوّن أوصافًا اصطناعية وافصل مقارنة تسلسل أزواج الاسم ونوع السائق عن استخراجها من `MySqlColumn`. اختبر غياب عمود وزيادته وتبديل المواضع وتكرار الاسم والنوع المجهول. اختبر «مدينة» واسمًا يحوي علامة الاقتباس الخلفية واسمًا فيه نقطة، والحالة المختلفة والمسافة النهائية وشكلين Unicode متشابهين. لا تطبيع أو استعمال تسمية بديلة. قارن نص `Rendered.sql` كاملًا و`binds` بما فيه هروب ! و% و_ وقيم تشبه SQL. افحص المفتاح المركب الكامل والجزئي والمفقود والفرز الصريح بأحد أطرافه. لا ترتيب ضمنيًا بالجزء الظاهر وحده.
- **بيانات مولدة مشتركة.** أنشئ `orders(id, city, phone, amount, cost)` بصفوف ألف ١٠٠ وألف ٥٠ وباء ٧٠ وقيَم دالة مخفية `HIDDEN_PHONE_71` و`payroll/HIDDEN_PAY_82`. أعطِ المبيعات قائمة معكوسة واطلب `city, amount` بالترتيب الفيزيائي، والمطابقة `id, city, amount, cost`. تحقق من الصفوف الثلاثة دون تجميع. قارن متعددات الصفوف عند تعادل الفرز. اختبر سحب amount من الأولى وحدها. النص وJSON المأذونان كاملان، ولا إذن بعلاقة حتى إن ظهر الطرفان.
- **حي لكل صيغة.** قارِن المخطط والأسماء في JSON ورأس CSV والقيم بعد فك ترميز كل صيغة على نتائج ممتلئة وفارغة وصفحة تالية فارغة. اختبر INT وBIGINT UNSIGNED فوق حد الموقّع وDECIMAL بمقياسين وDOUBLE وTINYINT(1) وVARCHAR بطولين وTEXT وDATE وDATETIME وTIMESTAMP وJSON وBIT وNULL في أعمدة مسموحة. وثّق لكل نسخة النوع الفيزيائي ووصف التحضير والصف الفعلي. اختبر تغيير الإشارة والدقة والطول مع ثبات DATA_TYPE. اختبر حدود الصفحات ٠ و١ و٢٠٠ و٢٠١ وتجاوز الإزاحة و`X-Has-Next` وحدي الصفوف والبايتات والقطع وسلامة CSV من المعادلات والفواصل والأسطر والاقتباس.
- **رفض مباشر.** كرر على الصفحة والملف جدولًا مجهولًا ومحجوبًا وعمودًا ممنوعًا في `sort_by` و`filter_col` و`search_col` مع نص عادي وفارغ. قارن الرد الخام بالمجهول المناظر عبر `ExplorerUnknownTable/ExplorerUnknownColumn` واختبر الأزواج الناقصة. صفر تنفيذ بيانات وملف وزيارة، ولا اسم في الترويسات أو الأخطاء أو السجل. فرّق عن فشل وصف صف بعد بدء التنفيذ، إذ المطلوب عندها صفر تسليم.
- **الاكتشاف والسحب.** سخّن كاش «الكل» وبدّل الدورين في الاتجاهين. افحص المخطط والتسميات القديمة والبحث والإكمال والحديثة والشجرة والمفضلة والمصغرات والمهملات والرجوع قبل العد والقطع، بلا تقدير صفوف أو علاقات. اختبر السحب والإعادة أثناء انتظار كل خانة وقبل الترويسات وبين دفعتين. تحقّق من `private, no-store` ومن توقف الباقي وعدم تسجيل زيارة ناجحة. لا رجوع إلى فهرس أوسع عند فشل المصدر.

## توزيع مقترح للمرحلة الرابعة

كل صف ملكية كتابة مستقبلية مستقلة، والملفات الجديدة مقترحة. يبدأ كل مالك باختبار يفشل للسبب المقصود. الرموز E وS وD تعني على الترتيب `crates/bi-engine/` و`crates/bi-server/src/` و`crates/bi-store/`. تثبّت التواقيع أولًا، ثم تعمل الشرائح المتباعدة بالتوازي. يتولى مالك الملف الأب وحده تسجيل الوحدات التابعة عند الربط.

| الشريحة | الملفات | شرط التسليم |
| --- | --- | --- |
| لقطة الاختيار | D`src/repos/permissions.rs`، D`src/repos/permissions/selection.rs`، D`tests/field_selection.rs` | القراءة المغلقة دون توسيع المنح العامة. |
| قرار التصفح | S`rbac.rs`، S`rbac/browse.rs`، S`rbac/browse_tests.rs` | دور ومصدر ومراجعة ومصفوفة المنع قبل الاتصال. |
| عقد المحرك والبناء | E`src/explorer.rs`، E`src/explorer/selected.rs`، E`src/explorer/selected_tests.rs` | تشغيل اختبارات SQL المشتركة وتوجيه محصور بالمحرك المدعوم. |
| اتصال ووصف مشتركان | E`src/mysql/mod.rs`، E`src/mysql/projection.rs`، E`src/mysql/read.rs`، E`src/mysql/projection_tests.rs` | يملك منطق التثبيت والمهلة والكاتب وحواجز السباق وتسجيل وحدتي النسختين. |
| MySQL 8 | E`src/mysql/projection/mysql8.rs`، E`src/mysql/projection/mysql8_tests.rs`، E`tests/live_projection_mysql.rs` | أثبت حالة الأحرف وإعدادات الأسماء، INVISIBLE وVIRTUAL/STORED والتمييز عن DEFAULT_GENERATED وJSON الأصلي، وتجربة القفل. |
| MariaDB 11 | E`src/mysql/projection/mariadb.rs`، E`src/mysql/projection/mariadb_tests.rs`، E`tests/live_projection_mariadb.rs` | أثبت التوليد والحقول غير المرئية والجداول ذات الإصدارات والمحركات الخارجية وتمثيل JSON المحتمل كـLONGTEXT. لا تنقل جدول توافق MySQL تلقائيًا. |
| PostgreSQL | E`tests/live_postgres_explorer.rs`، E`tests/projection_postgres.rs`، S`rbac/browse/postgres_tests.rs` | ارفض المحدّد قبل فتح مجمع والتفعيل عند وجود مسار له. احتفظ باختبار القديم الحي. `postgres/catalog.rs` يقرأ pg_catalog و`postgres/read.rs` يستعمل prepare_with، ولا يثبت ذلك العقد الجديد. |
| SQLite | E`tests/sqlite_explorer.rs`، E`tests/projection_sqlite.rs`، S`rbac/browse/sqlite_tests.rs` | الرفض نفسه قبل فتح الملف، وانحدار القديم بملف tempfile. `sqlite/catalog.rs` يقرأ table_xinfo مع أعمدة مولدة ويختصر النوع، و`sqlite/read.rs` يحضّر قبل الجلب. |
| تسليم المستعرض | S`routes/explorer/{mod.rs,params.rs,field_tests.rs,live_tests.rs,revision_tests.rs}` | ربط الصفوف والملف وحراسة الانتظار والسحب بعد نجاح أدلة النسختين. |
| الاكتشاف | S`routes/explorer/{schema.rs,names.rs,discovery_tests.rs}`، S`routes/search.rs`، S`routes/search/tables.rs` | تمرير قرار كل مصدر إلى البحث والمخطط والتسميات. |
| آثار الزيارة | S`routes/{me.rs,workspace.rs,me/tests.rs,workspace/nav_tests.rs}`، D`src/repos/{recent_views.rs,favorites.rs}` | تنقية قبل العد والقطع، وجرد أي مخرج إضافي قبل فتحه. |

يتشارك MySQL وMariaDB حاليًا `SourceKind::MySql`. تُختبر هوية النسخة على اتصال القراءة، ويُرفض غير المثبت. لا تُعدّ تجربة لم تُنفّذ على نسختها نجاحًا. المرجع الحالي E`tests/live_explorer.rs` يعمل بميزة `live-db` وقارئ فقط، لذلك يحتاج اختبار DDL إلى تجهيز كاتب معزول من مدير الاختبار. اختبارات رفض قرار PostgreSQL وSQLite ممكنة محليًا، أما إثبات رفض الحفظ الفعلي فينتظر مسار التفعيل في المرحلة الخامسة.

**حد القبول.** يحتفظ المدير لكل نسخة بدليل إصدارها ومصفوفة الأنواع وانتظار القفل وتحريره ونتيجة كل مخرج بلا أسرار. تتبعها فحوص `just check` و`just test-db` و`node --test tools/mijhar-mcp/*.test.mjs` و`just mem` وقياس Linux وبقية حالات العقد. هذه متطلبات لاحقة، ولم يُنفذ منها شيء في هذا التدقيق.
