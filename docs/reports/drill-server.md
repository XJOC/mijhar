# تقرير: drill-server

صفوف النقر في الخادم (الخطة 2.24): ترحيل الإصدار كله `008_drill_share.sql`، ومصدر صفوف اختياري لكل بطاقة، والمساران `POST /widgets/:id/rows` و`rows.csv`. العقد: القسم 0 (2.24) والقسم 6 (`008`) والقسم 8 من `PROJECT_PLAN.md`، بلا تغيير فيه.

## ما تغيّر (ملفاً ملفاً)
* `crates/bi-store/migrations/008_drill_share.sql` (جديد): العمود `widgets.rows_sql`، وجدول `public_links` (لا يستعمله هذا المسار)، وإعادة بناء `query_logs` بلا قائمة المصادر في `CHECK`، مع نقل رقم آخر معرّف من `sqlite_sequence` (بإدراج صف للجدول الجديد قبل نسخ الصفوف) ليبقى رقم صف محذوف محذوفاً.
* `crates/bi-store/src/models.rs`: `QuerySource` يكسب `Drill` و`Public`، وتعليقه يقول إن القائمة هنا وحدها. `rows_sql` في `Widget` و`WidgetRow`.
* `crates/bi-store/src/json_fields.rs`: `visual_config.click` (`Click::Auto | Off`) اختيارياً بلا كتابة حين يغيب، فبطاقة محفوظة قبله تُقرأ وتُكتب كما كانت.
* `crates/bi-store/src/repos/widgets.rs`: `rows_sql` في `WidgetInput` وفي `INSERT` و`UPDATE`.
* `crates/bi-store/src/widget_rules.rs`: `rows_sql` نص غير فارغ في الرسوم، و`NULL` إلزامي في `text` و`heading` (القاعدة في المستودع كما في العقد، لا في `CHECK`).
* `crates/bi-store/tests/migrations.rs`: ثلاثة اختبارات للترحيل (السجلات بمعرّفاتها ومصادرها الأربعة، والفهرس، و`foreign_key_check` فارغ، و`drill` و`public` مقبولان، ومعرّف جديد يتجاوز المحذوف؛ والعمود `rows_sql`؛ وجدول `public_links` بالـhash والحذف المتتالي).
* `crates/bi-store/tests/widget_rules.rs` و`visual_config.rs` و`widgets.rs` و`query_logs.rs` و`db.rs`، وسطر `rows_sql: None` في `dashboards.rs` و`dashboard_with_tabs.rs` و`tabs.rs` و`widget_project.rs`: اختبارات القواعد والقراءة والكتابة، وتحديث قائمة الجداول.
* `crates/bi-engine/src/dialect.rs` (جديد): `quote` و`marker` انتقلتا من `explorer.rs` إلى مكان واحد يستعمله المستعرض واللفّ.
* `crates/bi-engine/src/drill.rs` (جديد): `RowsBy` و`wrap`. تُحذف المسافات و`;` من آخر المصدر، وسطر جديد قبل القوس، وعلامة المتغير التالية، والقيمة تُربط. ثمانية اختبارات (`;` ومسافات، وتعليق `--` و`#` في السطر الأخير، واسم فيه علامة اقتباس أو عربي، وقيمة `'` و`--`، وPostgreSQL بعد آخر متغير، ومصدر فارغ).
* `crates/bi-engine/src/executor.rs`: `execute_by` بجانب `execute`، وهما يشتركان في دالة `run`؛ اللفّ بعد القالب وقبل الحارس، فالحارس يقرأ ما تشغّله القاعدة. اختبارات: كتابة وجملتان وقاعدة أخرى ودالة ممنوعة داخل المصدر كلها `blocked`.
* `crates/bi-engine/src/explorer.rs`, `lib.rs`: استعمال `dialect` و`pub mod drill`.
* `crates/bi-engine/tests/live_postgres.rs`: اختباران حيّان على PostgreSQL 17.
* `crates/bi-server/src/routes/drill.rs` (جديد): `rows` و`rows_csv`. البطاقة تُفتح بـ`Target::open` نفسها التي يفتحها `run` (فحص `can_run_widget` الموجود، و422 للنوعين النصيين، و409 لمشروع معطّل)، ثم فحص `by`، ثم 404 لبطاقة بلا مصدر، قبل أخذ خانة النتيجة. بلا كاش.
* `crates/bi-server/src/routes/widgets.rs`: `Target` وحقوله و`open` صارت `pub(super)` ليستعملها المساران.
* `crates/bi-server/src/query/mod.rs`: `run_logged_by`، و`capped_to_page` (1000 صف و256 KB أو حد المشروع إن كان أضيق) تشترك فيها قائمة القيم والصفوف، و`json_output`.
* `crates/bi-server/src/routes/admin/widgets.rs`: `rows_sql` في `POST` و`PUT` ورد البطاقة (للمدير وحده، وغيابه لغيره كـ`sql_query`)، و`rows` لكل من يفتح اللوحة (`rows_sql` غير فارغ و`click` ليس `off`).
* `crates/bi-server/src/routes/mod.rs`: المساران، ووحدات الاختبار الجديدة.
* `crates/bi-server/src/routes/dashboards.rs`: تحديث مفاتيح الرد في اختبار المشاهد.
* `crates/bi-server/src/routes/rows_source_tests.rs` (جديد): حفظ `rows_sql` وتغييره ومسحه، والمرفوض (فارغ، وفي `text` و`heading`، ونوع خاطئ)، و`click`، ورد اللوحة للمدير والمشاهد (لا تسرّب لنص `MARKER`).
* `crates/bi-server/src/routes/drill_tests.rs` (جديد): الصلاحية و404 و422 لـ14 جسماً خاطئاً ولحدّي الطول، وبطاقة بلا مصدر، ومشروع معطّل، والحارس، وسجل `drill` و`export`، وأن كاش `run` لا يجيب عن الصفوف.
* `crates/bi-server/src/routes/drill_live_tests.rs` (جديد، `live-db`): القيمة المنقورة وفلتر اللوحة، وقيم ضارة، وعمود غير موجود، واسم عربي وبه علامة اقتباس، والقطع عند 1000 وعند `max_rows`، وCSV بالـBOM وحماية المعادلات.
* `crates/bi-server/src/test_support.rs`: `rows_widget` وحقل `rows_sql`.
* `frontend/src/api/types.ts`: `click` و`rows_sql` و`rows` (اختياري في النوع حتى تبقى بيانات اختبارات الواجهة القائمة تمرّ typecheck).
* `scripts/mem-load.sh`: صنف `rows` (10 طلبات، كلها مقطوعة عند 1000 صف، والمتوقع 90 تشغيلاً للمحرك بدل 80).
* `tools/metabase-import/src/convert.rs` و`text_cards.rs` و`plan/tabs.rs`: سطر `rows_sql: None` في ثلاثة مواضع (خارج القائمة المسموحة، انظر الأسئلة).

## نتائج الفحوص
* `just check` كاملاً بعد دمج `main` الأخير (وفيه `006_project_connection.sql`): نجح (check-rules وfmt وclippy واختبارات Rust وtypecheck وlint و1072 اختباراً للواجهة وbuild).
* `just test-db` كاملاً (MySQL 8.4 على 33521، وMariaDB 11.4 على 33522، وPostgreSQL 17 على 33541 لأن 33524 كان مشغولاً بمسار آخر): نجح قبل الدمج الأخير وأُعيد بعده ونجح، ومعه اختبارات الصفوف الحيّة على الثلاثة. حُذفت الحاويات بعده.
* `just mem` (macOS، MySQL 8.4 مؤقتة على 33523 والخادم على 8181، هدوء 20 ثانية): كل أصناف الخليط أجابت كما يُتوقع، ومنها `rows` 10 من 10 بـ`200` ومقطوعة، و90 تشغيلاً للمحرك و20 إصابة كاش. الأرقام اتجاه فقط لأن الحد الرسمي يُقاس على Linux ولم يُشغَّل (`just mem-linux` لم يُشغَّل):
  * قبل (الخليط بلا `rows`): بعد الحمل 58.0 MB، بعد الهدوء 11.7 و12.0 MB.
  * بعد (الخليط مع `rows`): بعد الحمل 42.6 MB، بعد الهدوء 11.7 و11.5 و11.7 MB. البدء 12.4 إلى 13.1 MB.
  * "قبل" هو الخليط القديم على الملف التنفيذي نفسه، لا بناء `main` منفصل. قفزة ما بعد الحمل تتفاوت بنحو 15 MB بين التشغيلات على macOS، فلا يُستنتج إلا أن الصفوف لا تُبقي أثراً بعد الهدوء.
* حُذف `target/` والحاوية `mijhar-drill-mem-mysql`، ولم يبقَ خادم على 8181. لم يُلمس الخادم على 8080.

## افتراضات وأسئلة مفتوحة
* **PostgreSQL والعقد:** العقد يكتب الشرط `mijhar_rows.<column> = <marker>`. على PostgreSQL تُعلَن القيمة المربوطة `text`، فالمقارنة مع عمود رقمي أو تاريخ تفشل (`operator does not exist`)، وهذا أشيع ما يُنقر عليه (شهر، سنة، رقم). لذلك يلفّ المحرك العمود هناك بـ`CAST(mijhar_rows."col" AS text) = $n`، والقيمة ما زالت تُربط. على MySQL الشرط حرفياً كما في العقد. الثمن: لا يستفيد فهرس من الشرط داخل مصدر الصفوف على PostgreSQL، وتاريخ بوقت يقارَن بنصه كما تكتبه القاعدة لا كما تعرضه الواجهة. أحتاج تأكيد المدير على هذا الانحراف.
* **خارج حدود المسار:** سطر `rows_sql: None` في ثلاثة ملفات من `tools/metabase-import/src` لأن `WidgetInput` حقل جديد وبدونه لا يُترجم `cargo test --workspace`، كما فعل مسار `builder-store` (البند نفسه في ملفه). لا منطق جديد.
* **ترقيم الترحيلات:** `main` فيه `006` الآن وليس فيه `007` بعد (مسار `builder-store`). اختبارات `008` تبدأ من قاعدة على `006`، واختبار إعادة بناء `projects` في `006` يستثني العمود `rows_sql` من مقارنته لأن `008` يضيفه بعدها. حين يُدمج `007` سيطبّقه `sqlx` بعد `008` في قاعدة رُحّلت إلى `008` قبلاً (لا يفحص الترتيب)، وقاعدة جديدة تأخذها كلها بترتيبها؛ على مسار `007` أن يفحص ذلك في اختباره.
* **`TRIM` في SQLite** يحذف المسافات وحدها، فالعمود يرفض `''` و`'   '` ويقبل نصاً من `\n` وحده؛ القاعدة الكاملة (`not_blank`) في المستودع كما في العقد.
* **`;` ثم تعليق:** المصدر `SELECT … ; -- ملاحظة` لا يُنظَّف (تُحذف المسافات و`;` من آخر النص فقط كما يقول العقد)، فيرفضه الحارس بـ422. المصدر الذي ينتهي بـ`;` أو بتعليق وحده يعمل (اختبار حيّ).
* **`rows` في نوع الواجهة اختياري** (`rows?: boolean`) لأن بيانات اختبارات الواجهة القائمة تبني `Widget` بلا الحقل، والخادم يرسله دائماً. مسار `drill-web` يقرر إن جعله إلزامياً.
* **الرسالة في `scripts/mem-check.sh`** ("150 requests (100 widget runs …)") صارت قديمة (160 و110) ولم أعدّلها لأن الملف خارج القائمة المسموحة.
* **ترتيب 403 و404 و422:** الصلاحية أولاً (فلا يعرف غريب شيئاً عن البطاقة)، ثم 422 للنوعين النصيين، ثم فحص `by`، ثم 404 لبطاقة بلا مصدر. بطاقة `click: "off"` لا يرفضها الخادم (المفتاح للواجهة؛ العقد لا يقول غير ذلك).
