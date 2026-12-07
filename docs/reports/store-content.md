# تقرير الإغلاق: مسار store-content

المسار اكتمل ودُمج في `main` بـ`--ff-only` (آخر commit: `2a7d9ac`)، و`just check` نجح كاملاً بعد الدمج.

**ملاحظة يجب أن تعرفها:** بعد الدمج الثاني من `main` وصل كود `server-auth`، وفيه `match` شامل على `StoreError` في `crates/bi-server/src/error.rs`. لذلك كسرت المتغيّرات الجديدة التي أضفتها (`Invalid` و`Json`) بناء `bi-server`. هذا الملف خارج حدود المسار، فلم ألمسه، وتراجعت عن المتغيّرين:
* اسم فلتر مكرر يعيد `Conflict` (رمز `conflict`).
* JSON مخزّن لا يطابق الـstruct يعيد `Database(sqlx::Error::Decode)` (رمز `internal`). هكذا يبلّغ `sqlx` نفسه عن أعمدة `Json<T>`.
* `width` خارج 1 إلى 4 يرفضه `CHECK` في القاعدة، ويصل `Database` (رمز `internal`).

## الملفات
* `crates/bi-store/Cargo.toml`: أضفت `serde` و`serde_json` من الـworkspace.
* `src/lib.rs`: أضفت الوحدة `json_fields`.
* `src/json_fields.rs` (جديد): `DashboardFilter` و`FilterKind` و`VisualConfig` بـ`deny_unknown_fields`، ودالتا ترميز وفك.
* `src/models.rs`: أضفت `Dashboard` و`DashboardSummary` و`Widget` و`WidgetInProject`، والأنواع `ChartType` و`QuerySource` و`QueryStatus`، وتحويل الصفوف الخام في هذا المكان وحده.
* `src/repos/mod.rs`: سجّلت المستودعات الثلاثة الجديدة.
* `src/repos/dashboards.rs` و`widgets.rs` و`query_logs.rs` (جديدة): المستودعات.
* `tests/dashboards.rs` و`widgets.rs` و`query_logs.rs` (جديدة): 15 اختباراً. لم أعدّل `tests/common` ولا الاختبارات القديمة ولا `001_init.sql`.

## الدوال العامة الجديدة
* `dashboards::{create, update, get, list, delete}`، و`DashboardInput`
* `widgets::{create, update, get, list, delete}`، و`WidgetInput`. الدالة `get` تعيد `WidgetInProject`.
* `query_logs::insert`، و`NewQueryLog`

## بوابة الجودة (بعد آخر دمج)

| الفحص | النتيجة |
|---|---|
| `cargo fmt --check` | نجح |
| `cargo clippy -D warnings` | نجح |
| `cargo test --workspace` | نجح |
| `npm run typecheck` | نجح |
| `npm run lint` | نجح |
| `npm run build` | نجح |

* `just mem` لم يُشغَّل، لأن المسار لا يمس مسار الاستعلام.
* أكبر ملف كود هو `models.rs` بـ247 سطراً.

## افتراضات وأسئلة مفتوحة
1. **رمز خطأ للمدخلات:** عرض غير صالح يصل الويب كـ500. أقترح أن يضيف مسار `server-admin` متغيّر `StoreError::Invalid` ويربطه برمز 400 في `bi-server`، أو أن يفحص `width` قبل الاستدعاء.
2. **`widgets::get`:** يعيد `folder_id` مع `project_id`، لأن `can_see_folder` تحتاج المجلد.
3. **`ChartType`:** يحمل `Serialize` و`Deserialize` حتى يقرأه الخادم من الطلبات مباشرة. أما `QuerySource` و`QueryStatus` فبلا serde.
4. **القيمة الافتراضية `'{}'` في المخطط:** لا تُقرأ كـ`VisualConfig` لأن الحقل `y` مطلوب. المستودع يكتب الـstruct كاملاً دائماً، فلا يظهر هذا إلا في صف أُدرج بـSQL خام.
5. **تعديل اللوحة:** لا ينقلها بين المجلدات، فهو يغيّر العنوان والوصف والفلاتر فقط.
6. **`dashboards::get`:** يعيد `folder_id` فقط، ولا توجد بعد `folders::get` لإكمال فحص الصلاحية.

لم أحذف الـworktree `../mijhar-wt/store-content` ولا `target/` الخاص به، وتركتهما لك بعد مراجعة `main`.
