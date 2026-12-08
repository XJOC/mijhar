# المسار: store-tabs

| | |
| --- | --- |
| المرحلة | الإصدار الثاني، مطابقة Metabase، البندان 1 و2: قاعدة البيانات والخادم (الخطة 2.17) |
| الفرع | `track/store-tabs` |
| الـworktree | `../mijhar-wt/store-tabs` |
| يعتمد على | `main` بعد commit الخطة 2.17 |
| يعمل بالتوازي مع | `server-filter-values` (Rust)، و`web-chart-types` و`web-filter-values` و`web-tabs` (واجهة) |

## الهدف
قاعدة البيانات والخادم للتبويبات، ولبطاقتي النص والعنوان، ولأنواع الرسم الخمسة الجديدة. العقد كله في `PROJECT_PLAN.md`:
* القسم 0، الإصدار 2.17.
* القسم 6: `004_tabs_cards.sql` وما تحته من قواعد. **انسخ SQL الترحيل من هناك كما هو.**
* القسم 8: شكل `GET /dashboards/:id`، ومسارات `Tab`، وحقول الخطة 2.17 في `Widget`، وسطر `text`/`heading` في `run`.

لا تغيّر العقد. إن وجدت فيه ما لا يعمل، توقف واكتب السبب في التقرير.

## الملفات المسموح تعديلها
* `crates/bi-store/migrations/004_tabs_cards.sql` (جديد)
* `crates/bi-store/src/models.rs`، و`crates/bi-store/src/json_fields.rs` (`VisualConfig` وحده)، و`crates/bi-store/src/repos/widgets.rs` و`repos/dashboards.rs` و`repos/mod.rs` و`repos/tabs.rs` (جديد)، و`crates/bi-store/src/lib.rs`، و`crates/bi-store/tests/**`
* `crates/bi-server/src/routes/dashboards.rs` و`routes/widgets.rs` و`routes/admin/widgets.rs` و`routes/admin/mod.rs` و`routes/admin/tabs.rs` (جديد) و`routes/mod.rs` و`routes/input.rs`، و`crates/bi-server/src/test_support.rs`، واختبارات هذه الملفات
* `tools/metabase-import/src/**`: فقط ما يفرضه المترجم بعد إضافة نوع أو حقل (ذراع `match` أو حقل في بناء `struct`). سلوك النقل لا يتغير.
* `docs/reports/store-tabs.md`

**الممنوع:** لا تلمس `DashboardFilter` ولا `crates/bi-server/src/query/**` (مسار `server-filter-values` يعدّلهما)، ولا `frontend/`. لا مكتبة جديدة. لا رمز خطأ جديد.

## الشرائح (commit لكل شريحة، والاختبار الفاشل أولاً)

### 1. الترحيل والأنواع
* ملف الترحيل كما في الخطة.
* `ChartType` يضيف: `Hbar` و`Combo` و`Funnel` و`Gauge` و`Progress` و`Text` و`Heading`. القائمة في هذا الـenum وحده.
* `Widget` يضيف `tab_id` و`body`.

**اختبار:** قاعدة عند الترحيل 003 فيها بطاقات وصفوف في `query_logs` مربوطة بها. بعد 004: البطاقات كما هي بأرقامها، وروابط السجل باقية، والفهرس موجود. وقيمة `chart_type` غير معروفة في القاعدة تُقرأ خطأً لا قيمة افتراضية.

### 2. التبويبات
* مستودع `tabs.rs` يحمل قاعدة التبويبات كلها (القسم 6)، وكل عملية في معاملة واحدة: إضافة، وأول تبويبين معاً، وتسمية وترتيب، وحذف مع نقل البطاقات أو بدونه، وحذف تبويب من اثنين.
* المسارات الثلاثة في `routes/admin/tabs.rs`، و`tabs` و`tab_id` في `GET /dashboards/:id`.
* `tab_id` في إنشاء البطاقة وتعديلها، بالقاعدة المكتوبة في القسم 8.

**اختبارات:** كل حالة في القاعدة، والاسم المكرر (`409 conflict`)، والاسم الفارغ والطويل، و`first_name` حيث لا يصح، و`move_to` من لوحة أخرى، وبطاقة بـ`tab_id` من لوحة أخرى، وحذف لوحة فيها تبويبات، وغير المدير (`403`).

### 3. بطاقة النص والعنوان
* الإنشاء والتعديل بالقواعد المكتوبة في القسم 8. `body` يصل في `GET /dashboards/:id` للمدير وغيره.
* `run` و`export` يردّان `422 invalid_input` قبل أي اتصال بقاعدة المشروع.

**اختبارات:** نص صالح، وعنوان صالح، وكل مخالفة مكتوبة (نص فارغ، وأطول من الحد، وعنوان فيه سطر جديد أو بعرض غير 4، و`sql_query` غير فارغ، و`project_id` مع نص)، وبطاقة عادية معها `body`.

### 4. حقول `visual_config`
* الحقول الستة اختيارية بافتراضاتها، و`deny_unknown_fields` باقٍ. بطاقة محفوظة قبل التغيير تُقرأ كما كانت.
* فحص كل حقل حيث يُفحص `money` اليوم، بالقواعد المكتوبة في القسم 8.

**اختبارات:** كل حقل مقبول في نوعه ومرفوض في غيره، و`goal` بقيمة صفر أو بالشكلين معاً، و`range` بحدود خارج المدى أو بترتيب خاطئ أو بعدد غير اثنين، و`lines` فارغة أو تساوي كل `y` أو فيها عمود ليس في `y`.

## الأداء والمبادئ
* **الأداء:** لا استعلام جديد في فتح اللوحة غير قراءة تبويباتها (استعلام واحد على SQLite). بطاقة النص لا تفتح اتصالاً بقاعدة مشروع.
* **DRY:** فحص الصلاحية وبناء الخطأ وتحويل الصفوف من الدوال الموجودة. قاعدة التبويبات في `tabs.rs` وحده.
* **YAGNI:** لا حقل ولا مسار ولا رمز خطأ خارج العقد.

## شرط القبول
* `just check` يمر، و`git status --short` فارغ قبل الدمج.
* `just mem` يمر، لأن المسار يعدّل ملف مسار التشغيل (`routes/widgets.rs`). اكتب رقمه في التقرير. احذف `target/release` بعده.
* قاعدة القرص (AGENTS.md و-10): `export CARGO_TARGET_DIR="$PWD/target"`، وبعد الدمج احذف `target/`.
* ادمج نفسك حسب AGENTS.md القسم و-2. مسار `server-filter-values` يعدّل `json_fields.rs` و`routes/dashboards.rs` و`routes/mod.rs` في مواضع أخرى: عند التعارض أبقِ سطور الطرفين.
* تقرير الإغلاق في `docs/reports/store-tabs.md`.
