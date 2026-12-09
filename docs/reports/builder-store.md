# تقرير إغلاق المسار: builder-store

## الخلاصة
الخادم يحفظ تعريف المنشئ بجانب SQL البطاقة، ويفحصه بدالة واحدة (`builder::validate`) في `bi-store` تستعملها المسارات وتستعملها أداة النقل لاحقاً، ويحفظ أسماء الجداول والأعمدة التي يكتبها المدير. لا SQL يُولَّد في الخادم، ولا يتغير مسار التشغيل. لا مكتبة جديدة ولا رمز خطأ جديد، فلا مفتاح ترجمة جديداً.

## ما تغيّر، ملفاً ملفاً
* `crates/bi-store/migrations/007_builder.sql`: العمود `widgets.builder_json` وجدول `schema_labels` كما في العقد حرفياً.
* `crates/bi-store/src/builder/mod.rs`: `BuilderDef` وكل أنواعه بـ`deny_unknown_fields`، وتطابق JSON الذي تنتجه أنواع `frontend/src/api/builder.ts`.
* `crates/bi-store/src/builder/validate.rs`: `validate` والحدود العددية وحجم 64 KB وكل المراجع الداخلية (الجدول مرة واحدة، و`from` قبل ربطه، والمحسوب المعرَّف، و`as` الفريد، و`result` من `as`، و`columns` فارغ مع التلخيص)، ونوعا `BuilderIssue` و`Rule`.
* `crates/bi-store/src/builder/condition.rs`: قواعد الشروط: الحقول التي تملكها كل عملية (ما سواها يُرفض)، وعدد القيم، وشكل الرقم والتاريخ، و`between`، و`last`، وأسماء الفلاتر.
* `crates/bi-store/src/builder/text.rs`: قواعد النص: الأسماء والقيم والتعبير، و`` ` `` و`{{` و`}}` و`[[` و`]]` و`\` و`%` و`_` في `LIKE` و`;` و`--` و`/*` وكلمة `select`، والرقم والتاريخ الصحيح.
* `crates/bi-store/src/lib.rs`: تصدير الوحدة `builder`.
* `crates/bi-store/src/models.rs`: `Widget.builder` و`WidgetRow.builder_json`، والقراءة عبر `json_fields::decode`.
* `crates/bi-store/src/repos/widgets.rs`: `WidgetInput.builder`، والكتابة في `create` و`update`، و`get_with_builder` و`list_with_builder` للمدير. `get` و`list` لا تسمّيان العمود في الاستعلام أصلاً (`NULL AS builder_json`)، فلا يُقرأ ولا يُحلَّل لغير المدير. أضفتُ `rows_sql` إلى قائمة الأعمدة بعد دمج `main`.
* `crates/bi-store/src/widget_rules.rs`: `content_fits` ترفض التعريف في `text` و`heading`، وترفض تعريفاً لا يمر بـ`validate` في غيرهما.
* `crates/bi-store/src/repos/schema_labels.rs` (جديد): `list` باستعلام واحد بترتيب المفتاح الأساسي، و`replace_table` في معاملة `BEGIN IMMEDIATE` واحدة، وحد 21000 اسم لكل مشروع و1000 عمود لكل جدول، وكل حدود الأسماء، و`LabelsError`.
* `crates/bi-store/src/repos/mod.rs`: تصدير `schema_labels`.
* `crates/bi-server/src/routes/admin/widgets.rs`: `builder` في `POST` و`PUT` (غيابه أو `null` يفصل البطاقة)، وفي `WidgetBody` للمدير وحده (`null` لبطاقة SQL، ويغيب كلياً لغيره)، والرد بعد الحفظ يقرأ بـ`get_with_builder`.
* `crates/bi-server/src/routes/dashboards.rs`: `GET /dashboards/:id` يستعمل `list_with_builder` للمدير و`list` لغيره.
* `crates/bi-server/src/routes/explorer/mod.rs`: فصل `browsable_project` (فحص صلاحية `/schema` نفسه) عن `browsable_source`، فلا نسخة ثانية من الفحص.
* `crates/bi-server/src/routes/explorer/names.rs` (جديد): `GET /projects/:id/labels` بفحص `/schema` نفسه ورد `project_inactive` للمشروع المعطّل، وبلا اتصال بقاعدة المشروع ولا سطر في `query_logs`.
* `crates/bi-server/src/routes/admin/labels.rs` (جديد): `PUT /admin/projects/:id/labels/:table`؛ حقل `label` إلزامي الحضور (نص أو `null`).
* `crates/bi-server/src/routes/admin/mod.rs`: تسجيل المسار الجديد، وإضافته إلى قائمة مسارات المدير التي يفحصها اختبار 403 و401.
* `crates/bi-server/src/routes/mod.rs`: تسجيل `GET /projects/:id/labels` وملفات الاختبار الجديدة.
* `crates/bi-server/src/test_support.rs`: `builder` في مُنشئَي `WidgetInput`، وتبسيط `VisualConfig` الفارغ حتى لا يتجاوز الملف 350 سطراً.
* `crates/bi-server/src/routes/builder_card_tests.rs` (جديد): الحفظ، وقراءة المدير، وغياب الحقل عن المشاهد، وأن المشاهد لا يتأثر بقيمة العمود التالفة، والفصل بـ`null` وبالغياب، ورفض التعريف الفاسد والتعريف في `text` و`heading`، وبقاء `sql_query` كما وصل.
* `crates/bi-server/src/routes/labels_tests.rs` و`labels_limit_tests.rs` (جديدان): القراءة والصلاحيات (كـ`/schema`)، والاستبدال والحذف، وترميز `:table`، وكل حد ورفض، و21000، و404.
* `crates/bi-store/tests/builder_shape.rs`: كل حالة في `frontend/src/features/builder/cases.json` (73) تُقرأ وتمر بـ`validate` وتعود إلى المرسَل بعينه، ومثال العقد، ورفض الحقول الغريبة والقيم خارج التعداد.
* `crates/bi-store/tests/builder_rules.rs` و`builder_conditions.rs` و`builder_fields.rs` و`builder_refs.rs` و`builder_common/mod.rs`: اختبار لكل حد وكل رفض وكل مرجع في العقد.
* `crates/bi-store/tests/widget_builder.rs`: الكتابة والقراءة والفصل، وأن القراءة العادية لا تلمس العمود، وأن تعريفاً انحرف عن البنية خطأ لا قيمة افتراضية، و`content_fits`.
* `crates/bi-store/tests/schema_labels.rs`: المستودع كله، ومنه الحدود وعزل المشاريع.
* `crates/bi-store/tests/migrations.rs`: بطاقات قاعدة على 005 تُرحَّل وتبقى صفوفها وعمودها `NULL`، وفحوص `schema_labels`، وحذف المشروع يحذف أسماءه، واستثناء `builder_json` من مقارنة إعادة بناء `projects`.
* `crates/bi-store/tests/db.rs`: قائمة الجداول تضم `schema_labels`.
* `crates/bi-store/tests/{dashboard_with_tabs,dashboards,query_logs,tabs,visual_config,widget_project,widget_rules,widgets}.rs` و`tools/metabase-import/src/{convert,text_cards,plan/tabs}.rs`: سطر `builder: None` في مُنشئات `WidgetInput`، بلا منطق جديد في الأداة.

## نتائج الفحوص (بعد الدمج الأخير مع main)
* `cargo fmt --all -- --check`: نجح.
* `cargo clippy --workspace --all-targets -- -D warnings`: نجح.
* `cargo test --workspace`: نجح، 923 اختباراً، لا فاشل.
* `scripts/check-rules.sh`: نجح.
* `npm run typecheck` و`npm run lint` و`npm run test` و`npm run build`: نجحت (لم أعدّل الواجهة).
* `just check` كاملاً بعد آخر دمج لـ`main`: نجح (قواعد المشروع، ثم fmt وclippy واختبارات Rust، ثم typecheck وlint واختبارات الواجهة وbuild).
* اختبارات `live-db` (MySQL حقيقي): لم تُشغَّل، فالمسار لا يمس قواعد المشاريع.
* `just mem`: لم يلزم، فمسار التشغيل لم يتغير: `run` و`export` و`preview-sql` لا تقرأ `builder_json` ولا تعرف `schema_labels`.

## القرارات والافتراضات
* **الترتيب بعمود عادي مع تلخيص:** المتصفح يرفضه، والعقد لا يعدّه من المرفوضات، فالخادم يقبله (اختبار يثبّت ذلك). إن أراد المالك رفضه في الخادم أيضاً فهو شرط واحد في `validate.rs`.
* **`}}` مرفوضة** في الأسماء والقيم والتعبير كما في العقد، والمتصفح لا يرفضها بعد (قائمة `TEMPLATE_MARKS` فيه ثلاثة رموز). يلزم مسار الواجهة إضافتها.
* **سنة التاريخ** من 1 إلى 9999؛ المتصفح أضيق قليلاً (سنوات 0 إلى 99 تُرفض عنده لأن `Date.UTC` يزيحها).
* **حقل غير مملوك للعملية بقيمة `null`** (مثل `"values": null` مع `empty`) يُقرأ غائباً ولا يُرفض، لأن بنية `Condition` واحدة لكل العمليات؛ وغير `null` يُرفض. المتصفح لا يرسل `null` إلا لجانب فارغ من `filter_range`.
* **`schema_labels`:** الحذف بـ`label: null` مع `columns: []` يرد 200 بعنصر فارغ الأسماء. المشروع المعطّل يرد `409 project_inactive` في القراءة كما يفعل `/schema`.
* **`main` تقدّم أثناء العمل:** دمجتُ `main` مرتين. التعارضات كانت في `repos/widgets.rs` و`widget_rules.rs` و`admin/widgets.rs` و`explorer/mod.rs` و`routes/mod.rs` و`migrations.rs` (إضافتا `rows_sql` في 008 و`builder_json` معاً)، وأبقيتُ الطرفين.
* **حدود الملفات:** عدّلتُ اختبارات `crates/bi-store/tests/` و`crates/bi-server/src/test_support.rs` لأن إضافة حقل إلى `WidgetInput` تكسر ترجمتها، وهي خارج القائمة المكتوبة في ملف المسار نصاً وداخل قصده.

## أسئلة مفتوحة
* هل يُرفض الترتيب بعمود عادي مع تلخيص في الخادم أيضاً؟ (أعلاه)
* مسار الواجهة يحتاج إضافة `}}` إلى قواعده وتوافق حد السنة، وإلا قبل المتصفح تعريفاً يرفضه الخادم.
