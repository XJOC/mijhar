# المسار: store-layout

| | |
| --- | --- |
| المرحلة | تعديل الخطة 2.7 (شكل اللوحة وارتفاع البطاقة) |
| الفرع | `track/store-layout` |
| الـworktree | `../mijhar-wt/store-layout` |
| يعتمد على | `main` بعد commit الخطة 2.7 |
| يعمل بالتوازي مع | `mem-fix` (في `query/` و`cleanup.rs` و`state.rs`) و`server-tail` (في `main.rs` واختبار الإيقاف) و`web-design` (في `frontend/`) |

## الهدف
حقلان جديدان من الخطة 2.7: `layout` لكل لوحة و`height` لكل بطاقة، من قاعدة SQLite حتى الـAPI وأداة نقل Metabase. المرجع: القسم 6 (`002_layout.sql`) والقسم 8 (لوحة وبطاقة) في `PROJECT_PLAN.md`.

## الملفات المسموح تعديلها
* `crates/bi-store/migrations/002_layout.sql` (جديد)
* `crates/bi-store/src/models.rs` و`crates/bi-store/src/repos/dashboards.rs` و`crates/bi-store/src/repos/widgets.rs`
* `crates/bi-store/tests/dashboards.rs` و`crates/bi-store/tests/widgets.rs` وملف اختبار جديد للترحيل إن لزم
* `crates/bi-server/src/routes/dashboards.rs` و`routes/widgets.rs` و`routes/admin/dashboards.rs` و`routes/admin/widgets.rs` و`src/test_support.rs`
* اختبارات `crates/bi-server/tests/**` التي تغطي اللوحات والبطاقات فقط
* `tools/metabase-import/src/**` و`tools/metabase-import/tests/**`

لا تلمس `query/` ولا `cleanup.rs` ولا `state.rs` ولا `main.rs` ولا `frontend/` (مسار `web-design` يضيف الحقلين في `api/types.ts`). لا مكتبة جديدة. `001_init.sql` لا يُعدَّل.

## الشرائح (commit لكل شريحة على الأقل)

### 1. الترحيل والنماذج
`002_layout.sql` كما في القسم 6 حرفياً. `layout` في Rust نوع مغلق (`enum` بقيمتين `seamed` و`spaced` عبر `serde`)، لا نص حر. `height` رقم بين 1 و3، والتحقق في مكان واحد.
**اختبار:** قاعدة أنشأها `001_init.sql` وفيها بطاقة `kpi` وبطاقة `line`، ثم الترحيل: `height` يصبح 1 للأولى و2 للثانية، و`layout` يصبح `seamed`. وقيمة خارج الحد يرفضها قيد `CHECK` نفسه.

### 2. الـAPI
`GET /dashboards/:id` يعيد `layout` و`widgets[].height`. `POST` و`PUT` في `/admin/dashboards` و`/admin/widgets` تقبل الحقلين وتلزمهما، كبقية الحقول. قيمة خارج حدها، أو حقل ناقص أو غير معروف: `422 invalid_input`.
**اختبارات:** إنشاء ثم قراءة بالقيم غير الافتراضية (`spaced` و`height` 3)، و`422` لكل من: `layout` غير معروف، و`height` 0 و4، وحقل ناقص.

### 3. نقل Metabase
الأداة تكتب `height` من `size_y` في بطاقة Metabase: 4 فأقل = 1، ومن 5 إلى 8 = 2، وأكثر = 3. واللوحة المنقولة `seamed`. اكتب القاعدة في تعليق يشرح السبب، وغطها في `tests/import.rs`.

## شرط القبول
* `just check` يمر، و`git status --short` فارغ قبل الدمج.
* `just test-db` يمر إن مسّت الشرائح ما يحتاجه (`COMPOSE_PROJECT_NAME=mijhar-test-layout MYSQL_PORT=33131 MARIADB_PORT=33132`).
* قاعدة القرص (AGENTS.md و-10): `export CARGO_TARGET_DIR="$PWD/target"`، وبعد الدمج احذف `target/` وأي حاويات أنشأتها.
* ادمج نفسك حسب AGENTS.md القسم و-2، وتقرير الإغلاق في `docs/reports/store-layout.md`.
