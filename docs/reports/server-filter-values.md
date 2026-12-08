# تقرير الإغلاق: مسار server-filter-values

الشريحتان اكتملتا، وكل خطوة في commit. الفلتر يقبل `values_query`، ومسار `GET /dashboards/:id/filters/:name/values` يشغّل الاستعلام بمسار تشغيل البطاقة نفسه: الصلاحية من `rbac`، والتنفيذ من `query::run_logged`، والكاش هو كاش النتائج، والسجل هو `query_logs`. لا مسار تنفيذ ثانٍ، ولا كاش ثانٍ، ولا قراءة للصفوف في الخادم. لم أغيّر العقد، ولم أضف رمز خطأ ولا مكتبة.

## الدمج
`main` تقدّم أثناء العمل (دمج `store-tabs`). `git merge main` اصطدم في `routes/dashboards.rs` وحده: سطر `dashboard: DashboardBody::new(dashboard, show_sql)` من عندي وسطر `tabs: ...` من عندهم، وأبقيتُ السطرين. commit الدمج `389cb7c`.

## الـcommits
| commit | الوصف |
|---|---|
| `0036227` | `feat(store/filters)`: `values_query` اختياري في `DashboardFilter` والنوع `ValuesQuery` |
| `6be681f` | `feat(server/dashboards)`: فحص الحفظ، وإخفاء `sql` عن غير المدير، و`values_query: null` في الرد |
| `0f3a97c` | `feat(server/cache)`: قائمة القيم في الكاش نفسه بمفتاح يميّزها عن نتائج البطاقات |
| `27fc066` | `feat(server/filter-values)`: المسار الجديد وحدود 1000 صف و256 KB |
| `6d7c675` | `test(scripts/mem)`: طلبات قوائم القيم في حمل الذاكرة |
| `12933f9` | `fix(scripts/mem)`: `wait` يخص طلبات القوائم لا الخادم |

## الملفات (ملفاً ملفاً)
* `crates/bi-store/src/json_fields.rs`: `DashboardFilter.values_query` (`#[serde(default, skip_serializing_if = "Option::is_none")]`) والنوع `ValuesQuery { project_id, sql }` بـ`deny_unknown_fields`، واختبارات الوحدة (فلتر قديم يُقرأ ويُكتب كما كان، و`null` يعني بلا استعلام، وحقل غير معروف أو ناقص يُرفض).
* `crates/bi-server/src/query/filters.rs`: `values_queries_are_valid` (SQL غير فارغ، ولا `allowed_values` معه) واختبارها.
* `crates/bi-server/src/query/cache.rs`: `Key` صار `enum` بنوعين (`Widget` و`Values`)، ونطاق داخلي `Scope` فيه `widget_id: Option<i64>` فلا يُسقط `forget_widget` القوائم، و`ValuesOwner` و`get_values` و`keep_values`. واجهة البطاقات (`Owner` و`get` و`keep`) لم تتغير حرفاً، فلم ألمس `routes/widgets.rs`. القائمة تدخل الـ8 MB بوزنها، والمقطوعة وما فوق 1 MB لا تُحفظ كما اليوم.
* `crates/bi-server/src/query/mod.rs`: `values_source` (حدود المشروع مقيّدة بـ1000 صف و256 KB، وحدّ المشروع الأضيق يبقى) واختباره.
* `crates/bi-server/src/routes/filter_values.rs` (جديد، 116 سطراً): المسار. الترتيب: الجلسة، ثم `rbac::can_open_folder` (قبل البحث عن الفلتر، حتى لا يعرف من لا يفتح اللوحة أسماء فلاترها)، ثم الفلتر (`404 not_found` إن غاب أو بلا استعلام)، ثم `rbac::can_run_widget` لمشروع الاستعلام، ثم الكاش، ثم خانة `Slots` والتنفيذ.
* `crates/bi-server/src/routes/filter_values/tests.rs` و`tests/live.rs` (جديدان): اختبارات المسار.
* `crates/bi-server/src/routes/mod.rs`: تسجيل المسار (سطر `mod` وأربعة أسطر للمسار).
* `crates/bi-server/src/routes/admin/dashboards.rs`: `DashboardBody::new(dashboard, show_sql)` بدل `From`، والنوعان `FilterBody` و`ValuesQueryBody` للرد، وفحص وجود مشروع كل استعلام عند الإنشاء والتعديل، وفحص القواعد في `validate`.
* `crates/bi-server/src/routes/admin/dashboards/values_query_tests.rs` (جديد): اختبارات الشريحة 1.
* `crates/bi-server/src/routes/dashboards.rs`: سطر واحد (`DashboardBody::new(dashboard, show_sql)`) وتعليق الرأس.
* `crates/bi-server/src/test_support.rs`: `fixtures::values_filter`، و`values_query: None` في `text_filter`.
* `scripts/mem-check.sh`: مرحلة `values_burst` بعد الحمل (انظر الذاكرة أدناه).
* ما فرضه المترجم فقط (`values_query: None` في بناء `DashboardFilter`): `tools/metabase-import/src/dashboard_filters.rs` (3 مواضع)، و`tools/metabase-import/tests/import.rs` و`tools/metabase-import/tests/multi_project.rs` و`crates/bi-store/tests/dashboards.rs` (سطر في كل منها). الثلاثة الأخيرة خارج `src/**` الذي سمح به ملف المسار، لكن الـworkspace لا يُترجم بدونها. سلوك النقل لم يتغير.
* `docs/reports/server-filter-values.md`: هذا التقرير.

## كيف يعمل
* **الصلاحية:** `403` لمشاهد بلا المجلد، قبل الكاش وقبل البحث عن الفلتر، ولا يُشغَّل شيء ولا يُكتب سجل. إن كان مشروع الاستعلام غير مشروع اللوحة فلا بد من صف في `project_permissions` له (الدالة نفسها التي تستعملها بطاقة من مشروع آخر).
* **التنفيذ:** `query::run_logged` بلا قيم فلاتر (`vars = &[]`)، كما تفعل معاينة المحرر بلا فلاتر. متغير `{{x}}` في الاستعلام يرد `422 template_undefined_variable`، والحارس يرد رموزه (`sql_not_select` و`sql_foreign_database` و`sql_multiple_statements`). حدود المسار تُطبَّق على `ProjectSource.limits` للطلب وحده، فالـpool لا يتأثر.
* **الكاش:** المفتاح `(اللوحة، اسم الفلتر)` من نوع غير نوع مفتاح البطاقة، والعمر 60 ثانية. حفظ اللوحة يُسقطها بـ`forget_dashboard`، وتعديل مشروع الاستعلام يُسقطها بـ`forget_project`.
* **السجل:** `source = dashboard`، و`widget_id` فارغ، و`project_id` هو مشروع الاستعلام. الإصابة من الكاش لا تُسجَّل كما في البطاقات.
* **الرد:** `values_query` يصل دائماً في `GET /dashboards/:id` (`null` بلا استعلام)، و`sql` داخله للمدير وحده ويغيب لغيره. في `filters_json` يبقى المفتاح غائباً لفلتر بلا استعلام. اختلفت صيغتا الكتابة والرد لأن الخطة تقول `null` في الرد، وملف المسار يقول "يُكتب بلا المفتاح" في التخزين؛ حملتُ الاثنين بنوع رد منفصل.
* **الذاكرة:** لا `Vec` من الصفوف ولا `serde_json::Value` ولا خيط جديد؛ الصفوف تُكتب في مخزن الإخراج كما في البطاقة، وحدّه 256 KB.

## الاختبار الفاشل أولاً (ما رأيته قبل الكود)
* **الشريحة 1، النوع:** `cargo test -p bi-store --lib json_fields`: `error[E0609]: no field values_query on type json_fields::DashboardFilter` (ثلاثة مواضع) و`E0422` لغياب `ValuesQuery`.
* **الشريحة 1، الخادم** (أربعة اختبارات جديدة وواحد معدَّل رسبت من أصل 15):
  * `create_and_update_a_dashboard`: الرد بلا `values_query` والمطلوب `"values_query": Null`.
  * `a_values_query_that_breaks_a_rule_is_refused_on_create_and_update`: `create: blank sql` رد `left: 201 right: 422`.
  * `a_values_query_is_saved_and_read_back`: الفلتر بلا مفتاح `values_query` والمطلوب `Null`.
  * `a_viewer_sees_which_project_a_list_comes_from_but_never_its_sql`: المشاهد رأى `{"project_id": 1, "sql": "SELECT secret_column FROM t"}` والمطلوب `{"project_id": 1}`.
  * `a_filter_saved_before_the_query_existed_...`: رسب بعد أن شددتُه ليفرّق بين مفتاح غائب و`null` (فهرسة `Value` تعطي `Null` للغائب، فلا تكفي).
* **الكاش:** `E0422` و`E0599` (`ValuesOwner` و`get_values` و`keep_values` غير موجودة).
* **المسار** (على مسار مؤقت يرد `404` دائماً): رسب 9 من 10، مثل `a_viewer_without_the_folder_is_forbidden_and_nothing_runs` (`left: 404 right: 403`) و`a_cached_list_does_not_reach_the_engine_and_is_not_logged` (`left: 404 right: 200`) و`a_list_that_is_not_cached_runs_on_the_query_project_...` (`left: 404 right: 503`) و`a_query_the_engine_refuses_answers_its_code` (`left: 404 right: 422`). الناجح وحده كان اختبار الـ`404`.

## الاختبارات المطلوبة في ملف المسار
| المطلوب | أين |
|---|---|
| فلتر قديم يُقرأ ويُكتب بلا المفتاح | `json_fields::tests::a_filter_saved_before_...` و`values_query_tests::a_filter_saved_before_the_query_existed_reads_without_one_and_stays_as_it_was` (يقارن نص `filters_json` المخزن) |
| حفظ صالح | `a_values_query_is_saved_and_read_back`، و`a_query_may_name_another_project_that_exists` |
| `sql` فارغ، ومشروع غير موجود، واستعلام مع `allowed_values`، وحقل غير معروف | `a_values_query_that_breaks_a_rule_is_refused_on_create_and_update` (سبع حالات، إنشاء وتعديل، ولا شيء يُحفظ) |
| مشاهد لا يرى `sql` | `a_viewer_sees_which_project_a_list_comes_from_but_never_its_sql` |
| مشاهد بلا المجلد: 403 ولا يُشغَّل شيء | `a_viewer_without_the_folder_is_forbidden_and_nothing_runs` (والكاش ممتلئ، وثلاثة أسماء منها غير موجود) |
| مشاهد بلا صلاحية مشروع الاستعلام: 403 | `a_list_from_another_project_needs_a_grant_on_that_project_too` |
| فلتر غير موجود أو بلا استعلام: 404 | `a_filter_that_is_missing_or_has_no_query_is_not_found` |
| طلبان يشغّلان الاستعلام مرة، وبعد حفظ اللوحة يُشغَّل من جديد | حياً: `live::a_list_is_the_engine_output_and_two_requests_run_it_once` (صف سجل واحد لثلاثة طلبات من مستخدمين، ثم صفان بعد الحفظ). وبلا قاعدة: `a_cached_list_does_not_reach_the_engine_and_is_not_logged` و`saving_the_dashboard_or_its_project_drops_the_cached_list` |
| أطول من 1000 صف يُقطع، ولا يُحفظ | حياً: `live::a_list_past_a_thousand_rows_is_cut_and_not_kept` (1000 صف و`truncated`، وصفان `truncated` في السجل). وفي الكاش: `a_cut_or_large_value_list_is_sent_but_not_kept` |
| 256 KB | حياً: `live::a_list_stops_at_256_kb` |
| حد المشروع الأضيق يبقى | `query::tests::a_value_list_reads_at_most_a_thousand_rows_and_256_kb`، وحياً `live::a_project_that_allows_less_than_a_list_keeps_its_own_limit` |
| الحارس يرد رمزه | `a_query_the_engine_refuses_answers_its_code`، و`a_blocked_list_is_logged_without_a_widget` |
| مشروع معطّل | `an_inactive_query_project_runs_nothing` (مشاهد `403`، ومدير `409 project_inactive`، بلا سجل) |
| اسم فلتر بمسافات وحروف عربية | `a_name_with_spaces_and_arabic_letters_is_found` |

## نتيجة الفحوص
| الفحص | النتيجة |
|---|---|
| `just check` (يشمل `check-rules` و`cargo fmt --check` و`cargo clippy --workspace --all-targets -D warnings` و`cargo test --workspace` و`typecheck` و`lint` و`vitest` و`build`) | نجح (exit 0) مرتين: قبل دمج `main` (208 اختباراً في `bi-server`)، وبعده (244 في `bi-server`، و336 في `vitest`) |
| `cargo clippy -p bi-server --all-targets --features live-db -D warnings` | نجح (قبل الدمج) |
| `just test-db` (`COMPOSE_PROJECT_NAME=mijhar-test-filter-values MYSQL_PORT=33371 MARIADB_PORT=33372`) | نجح على MySQL 8.4 وMariaDB 11.4 بعد الدمج: 262 اختباراً في `bi-server` لكل منهما (226 قبله)، منها الأربعة الحية الجديدة. حاويتاي حُذفتا بالسكربت |
| `just mem` | نجح، انظر أدناه |

## الذاكرة (`just mem`)
* **الإعداد:** MySQL 8.4 مؤقتة (حاوية باسم `mijhar-mem-filter-values` على 33373، فيها `scripts/mem-seed.sql` ومستخدم قراءة) و`MEM_DB_URL`، على macOS بهدوء 60 ثانية. بلا `MEM_DB_URL` يقيس `/health` وحده ولا يدخل مسار الاستعلام.
* **الحمل شمل قائمة القيم: نعم.** الخليط القديم (100 طلب) كما هو ونتائجه كما كانت (80 وصولاً للمحرك و20 إصابة كاش)، ثم 40 طلب قائمة متزامنة: 30 على فلتر `whole` (500 صف) و10 على فلتر `cut` (الجدول كله، يُقطع عند 1000 صف).
  * `whole`: 30 من 30 ردّت 200 كاملة، ووصل 7 منها المحرك والباقي (23) من الكاش (الطلبات المتزامنة قبل أول نتيجة تعمل كلها، كما في البطاقات).
  * `cut`: 10 من 10 ردّت 200 مقطوعة، ووصلت المحرك كلها لأن المقطوع لا يُحفظ.
* **الرقم:** بعد البدء 11.6 MB، بعد الحمل 22.6 MB، **بعد هدوء 60 ثانية 11.4 MB** (الحد 50 MB). `VmHWM` غير متاح على macOS (يطبع `-`). الحمل بعد الخليط قبل القوائم 42.4 MB في هذا التشغيل. تشغيل أول أُوقف بسبب خطأ في سكربتي (`wait` بلا معاملات ينتظر الخادم نفسه)، وكان فيه 57.5 MB بعد الخليط والجهاز مشغول ببناء مسارات أخرى. أصلحته في `12933f9` وأعدت التشغيل.
* **ما لم يُشغَّل:** `just mem-linux` (الرقم الرسمي على Linux). أرقام macOS اتجاه فقط، كما يقول `mem-check.sh`.
* حُذف `target/release` بعد القياس، والحاوية.

## ما لم يعمل كما كُتب، وملاحظات
1. **`scripts/mem-check.sh` لا يحمل الحمل:** الخليط في `scripts/mem-load.sh` وهو خارج الملفات المسموحة. لم ألمسه، وأضفت المرحلة في `mem-check.sh` (دالة `values_burst` تحفظ فلترين بـ`PUT /admin/dashboards/:id` ثم تطلب القائمتين). الأنظف أن تكون صنفاً في خليط `mem-load.sh`؛ يُنقل إن سمح المدير.
2. **`values_query` في `filters_json` وفي الرد:** المخزن يغيب مفتاحه لفلتر بلا استعلام (كما في ملف المسار)، والرد يحمل `null` (كما في الخطة). نوعان: `DashboardFilter` للتخزين، و`FilterBody` في `admin/dashboards.rs` للرد. إن أراد المدير توحيدهما يُحذف `skip_serializing_if` من `json_fields.rs`، لكن المخزن سيحمل `"values_query":null` لكل فلتر يُحفظ بعدها.
3. **الاستعلام لا يُفحص عن `{{…}}` عند الحفظ:** اقتراح التصميم كان يرفضه، والعقد (القسم 8) لا يذكره، فتبعت العقد. عند التشغيل يرد `422 template_undefined_variable`، والمعاينة (`preview-sql` بلا فلاتر) تعطي الجواب نفسه.
4. **قائمة مقطوعة (أكثر من 1000 صف) لا تُحفظ في الكاش** كما يقول ملف المسار، فكل طلب لها يصل المحرك. الحد الأعلى لعمر الاستعلام "مرة في الدقيقة لكل فلتر" يصدق على القوائم الكاملة فقط. تحمي منه خانات `Slots` و`QueryLimiter` ومهلة المشروع، وReact Query في الواجهة (طلب عند فتح الفلتر فقط).
5. **مشروع استعلام حُذف بعد الحفظ** يرد `404 not_found` للقائمة (لا رمز جديد). يحدث فقط لمشروع بلا مجلدات، وهو الوحيد الذي يقبل الحذف.
6. **فحص وجود المشروع عند الحفظ** يكرر تحويل `NotFound` إلى `invalid_input` الموجود في `checked` داخل `routes/admin/widgets.rs`؛ لم ألمسه لأن مسار `store-tabs` يعدّله. يمكن توحيدهما لاحقاً.
7. **الطلبات المتزامنة قبل أول نتيجة** كلها تصل المحرك (كما في البطاقات)؛ لم أغيّر الكاش ليدمجها.
8. **سؤال مفتوح:** هل يُسمح لمشروع الاستعلام بأن يكون أي مشروع موجود (كما في العقد) أم مشروع بطاقة من اللوحة فقط (كما في اقتراح التصميم)؟ اتبعتُ العقد: أي مشروع موجود، والصلاحية تُفحص عند القراءة.
