# تقرير الإغلاق: مسار server-explorer

الشرائح الأربع اكتملت، كل شريحة في commit، ودُمج `main` بلا تعارض. الخادم صار يقدّم مسارات المستعرض الثلاثة فوق `bi_engine::explorer`.

## ما تحتاجه الواجهة (`web-explorer`)
الأشكال كاملة في القسم 8، كتلة "المستعرض". الخلاصة:

| المسار | الرد | الترويسات |
|---|---|---|
| `GET /api/v1/projects/{id}/schema` | `{ "tables": [ { "name", "approx_rows", "columns": [ { "name", "type", "primary_key" } ], "relations": [ { "column", "ref_table", "ref_column" } ] } ] }` | — |
| `GET /api/v1/projects/{id}/tables/{table}/rows?page&per_page[&sort_by&sort_dir][&search_col&search][&filter_col&filter_val]` | `{ "columns", "rows", "truncated" }` كرد `run` | `X-Has-Next: true\|false` في كل رد 200 |
| `GET /api/v1/projects/{id}/tables/{table}/export.csv` بالمعاملات نفسها | CSV بـBOM | `X-Row-Count` دائماً، و`X-Truncated: true` عند القطع، و`Content-Disposition: attachment; filename*=UTF-8''<اسم الجدول مرمّزاً>.csv` |

* **اسم الجدول في المسار** يُرمَّز بـ`encodeURIComponent`، ويطابق اسماً من `/schema` حرفياً.
* **`page` و`per_page` إلزاميان في `/rows`**، واختياريان بلا أثر في التصدير، فتستطيع الواجهة إرسال الـquery string نفسه للاثنين.
* **كل زوج كامل أو غائب:** `sort_by`+`sort_dir`، و`search_col`+`search`، و`filter_col`+`filter_val`. نصف زوج أو معامل غير معروف: `422 invalid_input`. `search` فارغ = بلا بحث.
* **العدد الكلي التقريبي** من `approx_rows` في `/schema` (`null` للـview).
* **أشكال الخطأ** (`{ "code": … }`):

| الحالة | الرمز |
|---|---|
| بلا جلسة | `401 unauthenticated` |
| بلا `can_browse_tables`، أو مشروع غير ظاهر (غير موجود أو معطّل أو بلا صف صلاحية) | `403 forbidden` |
| المدير على مشروع معطّل / غير موجود | `409 project_inactive` / `404 not_found` |
| جدول ليس في الفهرس | `404 explorer_unknown_table` |
| عمود ليس في الجدول | `422 explorer_unknown_column` |
| `page` = 0، أو `per_page` = 0 أو فوق 200 | `422 explorer_invalid_page` |
| فهرس فوق حدوده | `422 catalog_too_large` |
| قاعدة غير مضبوطة أو لا يُوصل إليها / مهلة | `503` / `504` كما في التنفيذ |

لا رموز جديدة، فلم يتغير `ar.json`: الرموز الأربعة مترجمة من مسار engine-explorer.

## ما تغيّر
* `PROJECT_PLAN.md`: كتلة "المستعرض" في فقرة "أشكال مشتركة" بالقسم 8 فقط (commit مستقل قبل الكود).
* `crates/bi-server/src/rbac.rs`: `can_browse_project` (المشروع ظاهر و`can_browse_tables`)، مع اختبار.
* `crates/bi-server/src/error.rs`: `explorer_unknown_table` صار `404`، والثلاثة الباقية `422`، مع اختبار الأربعة.
* `crates/bi-server/src/query/mod.rs`: `logged` (كتابة صف `query_logs` ثم المخرج أو الخطأ)، و`run_logged` يمر بها، فالسجل مكتوب في مكان واحد. و`csv_response` انتقل إليه من `widgets.rs` ليشترك فيه التصديران.
* `crates/bi-server/src/routes/widgets.rs`: `csv_response` صار سطرين يستدعيان المشترك. الملف نقص من 534 إلى 514 سطراً، والسلوك واختباراته كما هي.
* `crates/bi-server/src/routes/mod.rs`: ربط المسارات الثلاثة.
* `crates/bi-server/src/routes/explorer/mod.rs` (جديد): المعالجات الثلاثة، و`browsable_source` (الصلاحية ثم المشروع نشط)، واسم ملف التصدير.
* `crates/bi-server/src/routes/explorer/params.rs` (جديد): الـquery string إلى `TableQuery` و`PageRequest`، مع اختبارات الوحدة.
* `crates/bi-server/src/routes/explorer/schema.rs` (جديد): شكل JSON لـ`/schema` بـ`serde`، يستعير الأسماء من الفهرس بلا نسخ.
* `crates/bi-server/src/routes/explorer/tests.rs` (جديد): اختبارات المسارات بلا قاعدة.
* `crates/bi-server/src/routes/explorer/live_tests.rs` (جديد): 8 اختبارات حية خلف `live-db`. فُصلت عن `tests.rs` حتى لا يتجاوز الملف 350 سطراً.
* `docs/reports/server-explorer.md`: هذا التقرير.

## كيف يعمل
* **الترتيب في كل طلب:** الجلسة (المستخرج)، ثم الصلاحية (`can_browse_project`)، ثم المشروع نشط (`runnable_source`)، ثم المحرك. لا كاش.
* **السجل:** صف بالمصدر `explorer` لكل صفحة وصلت المحرك، و`export` للتصدير، عبر `query::logged`. `/schema` لا يُسجَّل، ولا الرفض قبل المحرك.
* **إبطال الفهرس:** لم يلزم كود جديد. `forget_project` يستدعي `Sources::invalidate`، وهو يزيل الـpool والفهرس معاً. اختبار حي يثبت ذلك.
* لا اسم جدول ولا قيمة بحث أو فلتر في `tracing`. لم يُضف أي سطر `tracing`.

## الاختبارات المطلوبة في ملف المسار
| الشريحة | الاختبار | أين |
|---|---|---|
| 2 | `viewer` بلا `can_browse_tables` يأخذ 403 | `a_viewer_who_sees_the_dashboards_but_may_not_browse_is_forbidden`، و`rows_follow_the_same_checks`، وفي التصدير |
| 2 | مشروع معطّل | `an_inactive_project_is_forbidden_to_a_viewer_and_inactive_to_an_admin` |
| 2 | مدير بلا صف صلاحية يدخل | `an_admin_without_a_grant_row_gets_in` |
| 3 | معاملات الاستعلام كلها تصل المحرك | `params::tests::every_parameter_reaches_the_table_query`، وحياً `every_parameter_reaches_the_engine_and_each_page_is_logged` |
| 3 | صفحة 0 وحجم 201 بالرمز الصحيح | حياً `a_page_out_of_range_is_refused_by_the_engine` (`explorer_invalid_page`) |
| 3 | جدول خارج الفهرس 404 | حياً `names_outside_the_catalog_are_refused` (ومنه `secret` من `other_db` واختلاف حالة الأحرف) |
| 3 | `X-Has-Next` في الحالتين | حياً، الاختبار الأول في الصف 4 من هذا الجدول |
| 3 | صف `query_logs` بالمصدر `explorer` | `a_page_that_reaches_the_engine_is_logged_as_explorer`، وحياً |
| 4 | ترويستا القطع وBOM | حياً `an_export_past_max_rows_is_cut_and_says_so` |
| 4 | الفرز والبحث والفلتر نفسها في التصدير | حياً `an_export_applies_the_same_sort_search_and_filter` |
| — | الفهرس يزول مع تعديل المشروع | حياً `changing_the_project_drops_its_catalog` |

## بوابة الجودة
| الفحص | النتيجة |
|---|---|
| `just check` كاملاً بعد دمج `main` | نجح: check-rules والاختبار الذاتي، fmt، clippy، `cargo test` (146 في `bi-server`)، typecheck، lint، اختبارات الواجهة (67)، build |
| دمج `main` الثاني (تقدّم أثناء كتابة التقرير) | دُمج ثم نُفّذ `--ff-only` قبل إعادة `just check`، خلافاً للترتيب في AGENTS.md و-2. أعدتُ `just check` كاملاً بعدها على `efb6f89` نفسه الذي يشير إليه `main`، فنجح (اختبارات الواجهة 73 بعد الدمج) |
| `cargo clippy -p bi-server --all-targets --features live-db -- -D warnings` | نجح |
| `just test-db` | نجح على MySQL 8 وMariaDB 11: في `bi-server` 157 اختباراً، منها 8 حية جديدة للمستعرض، والمحرك كما هو. شُغّل قبل فصل ملف الاختبارات الحية؛ الفصل نقل الكود فقط، وclippy بالميزة نجح بعده |
| `just mem 5` (macOS) | قبل المسار 8.1 MB بعد الهدوء، وبعده 9.6 MB، من حد 50 MB |

## افتراضات وأسئلة مفتوحة
1. **المنافذ:** ملف المسار يقترح 33081/33082، لكن حاوية `mijhar-wd-db` (مسار web-dashboards) كانت تحجز 33081. شغّلت بـ`COMPOSE_PROJECT_NAME=mijhar-test-explorer MYSQL_PORT=33083 MARIADB_PORT=33084`، ولم تبقَ حاوية.
2. **`just mem` لا يقيس المستعرض:** السكربت يطلب `/health` فقط. الفرق بين القياسين (8.1 و9.6 MB) ضمن تذبذب macOS. والقياس الأول بُني أثناء الشريحتين 1 و2.
3. **مشروع غير موجود لغير المدير `403` لا `404`**، حتى لا يعرف المستخدم أي المعرّفات موجودة. المدير يرى `404`.
4. **فحص شكل المعاملات (`422 invalid_input`) يسبق الصلاحية** حين يفشل تحليل الـquery string نفسه (رقم غير صالح أو معامل غير معروف)، لأن المستخرج يعمل قبل المعالج، كما في جسم `run`. فحص الأزواج يأتي بعد الصلاحية.
5. **اسم ملف التصدير بـ`filename*` (RFC 6266)** لا `filename="…"`، لأن اسم الجدول قد يحوي عربياً أو `"`. الواجهة تسمّي الـBlob بنفسها على أي حال.
6. **`/schema` يعرض ما قرره المدير فقط:** الاسم والنوع والمفتاح الأساسي والعلاقات، ومعها `approx_rows` لأن القسم 7 يطلب العدد التقريبي. `view` و`nullable` في المحرك لم يُعرضا؛ إضافتهما سطر لكل منهما إن احتاجتهما الواجهة.
7. **ملفا الاختبارات منفصلان:** اختبارات المعالجات في `routes/explorer/tests.rs` و`live_tests.rs` (وحدتا `#[cfg(test)]` داخل الوحدة نفسها) لا داخل `mod.rs`، حتى يبقى كل ملف تحت 350 سطراً.
