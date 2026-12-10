# تقرير: question-server

الأسئلة المحفوظة (2.33) في المخزن والخادم. محتوى كل بطاقة استعلام انتقل إلى `questions` بالترحيل `016`، والقراءة من view اسمه `cards`. الأسئلة تُنشأ وتُشغَّل وتوضع على اللوحات وتُحفظ من البطاقات بصلاحيات العقد. لا واجهة في هذا المسار.

## تجربة الترقية الحية

جرّبتها مرتين: مرة من خادم `main` (`73c3532`)، ومرة من **صورة الإصدار المنشور `v2.1.0`** إلى البناء النهائي. في المخزن: لوحة مرتبة فيها بطاقات SQL ومنشئ ونص وعنوان، ولوحة بتبويبات، وبطاقة محذوفة أعلى معرّفاً، وتنبيه أطلق وأُرسل بريده، وتقرير أُرسل، ورابط عام، وسجل تشغيل، على MySQL حقيقية.

* صفوف البطاقات عموداً عموداً، وكل صف في الجداول التي تشير إليها (التنبيهات ومستلموها وأحداثها، والتقارير وتشغيلاتها، والروابط، والسجل)، واللوحات والتبويبات: **متطابقة** (47 سطراً قبل وبعد).
* ردود الـAPI الستة والعشرون (اللوحتان، التنبيه، التقرير، الرابط، السجل، الشجرة، البحث، الصفحة العامة، التشغيل والصفوف والتصدير): **كما كانت**، عدا الحقول الجديدة.
* `foreign_key_check` فارغ، و`integrity_check` سليم، وعدّاد معرّفات البطاقات باقٍ.
* ثم على المخزن المرقّى: حفظ البطاقة التي عليها تنبيه سؤالاً (التنبيه عليها)، ووضعه على لوحة ثانية (نُسخ فلتره)، وتشغيله من صفحته ومن البطاقتين بالنتيجة نفسها، وتعديله فتغيّرت اللوحتان، وفحص التنبيه بالـSQL الجديد، ورفض حذفه، وحذف اللوحة الثانية وبقاؤه.

## الذاكرة (`just mem` على macOS، بلا `frontend/dist`، بالميغابايت)

| البناء | بعد البدء | بعد الحمل | بعد 60 ثانية هدوء |
| --- | --- | --- | --- |
| هذا الفرع | 14.2 | 76.8 | 14.0 |
| `main` الحالي (`3cc3833`) | 13.7 | 79.5 | 15.0 |
| `main` قبل التغيير (`73c3532`) | 13.8 | 75.7 | 14.2 |

لا فرق خارج تذبذب القياس.

## الفحوص

* `just check` بعد آخر دمج لـ`main` (وفيه محرك SQLite): نجح. Rust: 1753 اختباراً. الواجهة: 1920 اختباراً، و`typecheck` و`lint` و`build`.
* `just test-db` (MySQL وMariaDB وPostgreSQL حقيقية): 2468 نجحت، 0 فشلت. شُغّل قبل دمج محرك SQLite، ولم يُعد بعده، وكذلك `just mem` وتجربة الترقية. لم يغيّر ذلك الدمج في الخادم إلا اختبارين.
* لم يُشغَّل: `just mem-linux`، ولا فتح الواجهة الحالية في متصفح على الخادم الجديد (اختباراتها وحدها، وأشكال الردود لم يتغير فيها إلا الإضافة).
* أداء: تشغيل البطاقة بعدد استعلامات SQLite نفسه للسؤال المحفوظ والبطاقة الخاصة، و`GET /dashboards/:id` والشجرة وقائمة الأسئلة لا يزيد عددها بزيادة البطاقات والأسئلة (اختبارات). خطط `cards` كلها بالفهارس.

## ما أُخذ من قرارات، وما خالف الوثائق

SQL الترحيل هو المكتوب في العقد، وتعليقاته بالإنجليزية.

1. **بطاقة النص والعنوان في `cards`** تقرأ `visual_config_json` بقيمة `{"x":null,"y":[]}`، والصف القديم فيه `"money":[]` أيضاً. المعنى واحد والنص يختلف. بطاقات الاستعلام متطابقة حرفاً.
2. **بطاقة نص تحمل SQL أو قاعدة** كان يرفضها `CHECK`، ولا عمود لها الآن، فيرفضها المستودع (`invalid_input`).
3. **بطاقة استعلام بلا قاعدة** لم تعد ممكنة (`questions.project_id NOT NULL`). الخادم كان يلزمها أصلاً.
4. **النص لا يصير استعلاماً ولا العكس** (العقد)، والنص والعنوان يتبادلان. ثلاثة اختبارات كانت تتوقع التحويل صارت تتوقع `422`. لم يُحذف اختبار.
5. **قيم فلتر السؤال** تُسجَّل بمصدر `question` مثل تشغيله.
6. **`PUT /admin/widgets/:id` بشكل المحتوى لبطاقة سؤال:** الصلاحية والقفل أولاً، ثم `422`.
7. **من لا يستخدم القاعدة** يبقى عنده `visual_config.click` كالمحفوظ، كما في البطاقة.

## لمسار الواجهة (`question-web`)

* كل بطاقة في `GET /dashboards/:id` فيها `question: null | {id, open}`. بطاقة السؤال ترسل في `PUT` المكان وحده: `{question_id, tab_id, position, width, height}`. الترتيب (`arrangement`) لم يتغير.
* `POST /admin/widgets` بالشكل نفسه مع `dashboard_id` يضع سؤالاً. `POST /admin/widgets/:id/question` يرد البطاقة.
* تعديل السؤال ممن لا يستخدم قاعدته: `sql_query: ""` و`rows_sql: null`، و`builder` و`project_id` و`folder_id` والفلاتر كما قُرئت. فلتر لا يقرأ استعلام قيمه يُرسل بلا `values_query` (إرسال `{project_id}` بلا `sql` خطأ `422`).
* `409 question_in_use`، وأسماء اللوحات من `GET /questions/:id` (`dashboards` و`hidden_dashboards`). `409 conflict` لبطاقة محفوظة أصلاً، وللسؤال 5,001.
* `search/index` فيه `questions`، و`cards` تُسقط ما فيها. الشجرة فيها `question_count`.
* سجل الاستعلامات: مصدر `question` ومفتاحه `question:<project_id>`، ويلزمه `querylog.source.question` و`querylog.tag.question` و`SOURCES` في `logView.ts`.

## لمسار النقل (`question-import`)

* `WidgetInput.question_id` و`WidgetInput::placing(...)`. حين يُملأ لا يُكتب من البطاقة إلا المكان، فيمكن إبقاء المحتوى عليها للتقرير.
* `repos::questions::create` (و`QuestionInput` و`MAX_SAVED`). **المستودع لا يفحص المحتوى:** الأداة تمرّر `content_fits` و`visual_config_fits` وقواعد الفلاتر (`tab` و`card` محجوزان، و`pairing_is_valid`).
* `create_with_widgets` و`create_with_tabs` تقبلان البطاقة ولا تنسخان فلاتر السؤال إلى اللوحة.
* `questions::list` بلا SQL. لمطابقة التشغيل الثاني: `questions::get` لكل سؤال، أو دالة قراءة جديدة.
* سلوك الأداة لم يتغير: بطاقاتها أسئلة خاصة. التغيير فيها سطر `question_id: None` في أربعة ملفات، وسطر SQL في اختبار.

## للإصدار

الترقية تعيد بناء `widgets`: اذكر `mijhar backup` قبلها في ملاحظات الإصدار.

## سؤال للمالك

بطاقة سؤال محفوظ على لوحة: من يبني في **مجلد اللوحة** ويستخدم القاعدة يقرأ SQL فيها ولو لم يرَ مجلد السؤال (قاعدة البطاقة، و"من يرى اللوحة يرى أسئلتها"). توصيتي: يبقى، لأنه يستخدم القاعدة أصلاً. ولا يعدّلها.

## ما تغيّر

### `crates/bi-store`
* `migrations/016_questions.sql`: الترحيل والـview والمشغّل.
* `src/error.rs`: رمز `question_in_use`.
* `src/json_fields.rs`: `with_filters`، دمج فلاتر السؤال في فلاتر اللوحة وإسقاط `range_to` المكسور.
* `src/models.rs`: صفوف البطاقة خرجت منه.
* `src/models/widget.rs`: صف `cards`، ومعه السؤال المحفوظ وفلاتره.
* `src/models/question.rs`: السؤال المحفوظ.
* `src/models/query.rs`: مصدر `Question`.
* `src/repos/mod.rs`: وحدة `questions`.
* `src/repos/widgets.rs` ← `widgets/mod.rs` (القراءة من `cards`) و`widgets/write.rs` (السؤال والبطاقة في معاملة).
* `src/repos/questions/mod.rs`: القائمة والقراءة ولوحات السؤال.
* `src/repos/questions/content.rs`: أعمدة المحتوى، للخاص والمحفوظ.
* `src/repos/questions/write.rs`: الإنشاء والتعديل والحذف وحفظ البطاقة والحد.
* `src/repos/questions/place.rs`: وضع سؤال على لوحة ونسخ فلاتره.
* `src/repos/locks.rs`: أقفال السؤال، وSQL أسئلة المجلدات.
* `src/repos/tree.rs`: `question_count` باستعلام واحد.
* `src/repos/search.rs`: أسماء الأسئلة، وإسقاط بطاقاتها.
* `src/repos/arrangement.rs`: نوع البطاقة من `cards`، وسؤالها قبل التعديل.
* `src/repos/dashboards.rs`: توقيع إدراج البطاقة.
* `src/repos/alerts/mod.rs`: العنوان من `cards`.
* `src/repos/query_logs/row.rs` و`groups.rs`: ربط `widgets` ثم `questions` صراحةً.
* `src/repos/query_logs/filter.rs`: مجموعة `question`.
* `src/repos/query_logs/plan_tests.rs`: خطة المجموعة الجديدة.
* `tests/questions_migration.rs`: الترقية من 015 والمفاتيح الجديدة.
* `tests/questions.rs`: بطاقات تضع سؤالاً، وثبات سؤال البطاقة.
* `tests/common/mod.rs`: helper لبطاقة SQL.
* `tests/migrations.rs`: القراءة من `cards`، وقيود البطاقة بأعمدتها الجديدة.
* `tests/widgets.rs`: قاعدة لكل بطاقة استعلام، ومنع التحويل.
* `tests/locks.rs` و`alerts.rs` و`query_logs.rs`: الإدراج عبر المستودع بدل SQL المباشر.
* `tests/tabs.rs` و`tree.rs` و`dashboards.rs` و`dashboard_with_tabs.rs` و`visual_config.rs` و`widget_builder.rs`: قاعدة للبطاقة وأسماء الجداول.
* `tests/arrange_migration.rs` و`db.rs`: القراءة من `cards`، والجدول الجديد.
* `tests/arrangement.rs` و`widget_project.rs` و`widget_rules.rs`: الحقل الجديد.

### `crates/bi-server`
* `src/error.rs`: `question_in_use` بـ409.
* `src/rbac/locks.rs`: قفل السؤال، وقفل فلاتره.
* `src/query/filters.rs`: متغيرات بلا قيمة.
* `src/query/cache.rs`: `forget_widgets`.
* `src/query/unattended.rs`: متغيرات الهدف.
* `src/routes/mod.rs` و`admin/mod.rs`: المسارات الجديدة.
* `src/routes/questions.rs`: القائمة والقراءة وشكل الرد.
* `src/routes/questions/run.rs`: التشغيل وقيم الفلتر.
* `src/routes/admin/questions.rs`: الإنشاء والتعديل والحذف.
* `src/routes/admin/widgets.rs`: شكلا `POST` و`PUT`.
* `src/routes/admin/widgets/body.rs`: رد البطاقة (انتقل) وفيه `question`.
* `src/routes/admin/widgets/build.rs`: فحوص المحتوى صارت للبطاقة والسؤال.
* `src/routes/admin/widgets/place.rs`: وضع بطاقة سؤال وتحريكها.
* `src/routes/admin/widgets/save.rs`: حفظ البطاقة سؤالاً.
* `src/routes/admin/dashboards.rs`: فحوص الفلاتر وشكلها متاحة للأسئلة.
* `src/routes/widgets.rs`: `Target::variables`، المكان الواحد لكل تشغيل.
* `src/routes/drill.rs`: يمر به.
* `src/routes/dashboards.rs`: `question.open`.
* `src/routes/build.rs`: صلاحية استعلامات القيم المنسوخة.
* `src/routes/filter_values.rs`: `read_list` مشتركة.
* `src/routes/search.rs`: `questions`.
* `src/routes/workspace.rs`: `question_count`.
* `src/routes/questions/tests/mod.rs` و`crud.rs` و`runs.rs` و`boards.rs`: اختبارات الأسئلة.
* `src/routes/build_tests/questions.rs` و`question_writes.rs` و`question_locks.rs`: كل رفض في القسم 8.
* `src/routes/build_tests/mod.rs`: تسجيلها.
* `src/routes/build_tests/sql_used.rs` و`text_card_tests.rs`: منع التحويل.
* `src/routes/search/limit_tests.rs` و`search/tests.rs` و`workspace/nav_tests.rs`: الجدول والحقل الجديدان.
* `src/routes/admin/query_logs/facets_tests.rs` و`admin/widgets/tests.rs`: الحقول الجديدة.
* `src/routes/builder_card_tests.rs` و`export/tests.rs`: أماكن المحتوى الجديدة.
* `src/test_support/cards.rs` و`counting.rs` و`fixtures.rs` و`reports.rs`: helpers.
* `src/alerts/live_tests/mod.rs` و`readings.rs`: الحقل والجدول الجديدان.
* `tests/public_links.rs`: الحقل الجديد.

### غير ذلك
* `tools/metabase-import/src/convert.rs` و`text_cards.rs` و`plan/tabs.rs` و`mailings/board.rs`: `question_id: None`.
* `tools/metabase-import/tests/mailings.rs`: العنوان صار في `questions`.
* `frontend/src/i18n/ar.json` و`en.json`: سطر `errors.question_in_use`.
* `docs/reports/question-server.md`: هذا الملف.
