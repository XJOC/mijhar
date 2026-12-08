# تقرير الإغلاق: multi-project-store

* **الفرع:** `track/multi-project-store`.
* **الـcommits:**
  * `313a9b3` feat(store): a widget carries its own project
  * `5a3e1bb` feat(server): run a widget on its own project
  * `47f652d` docs(reports): multi-project-store closing report
  * `8046e47` دمج `main`، ثم commit إصلاح اختبار الواجهة وإكمال هذا التقرير.
* **حدود المسار:** كل ملف معدَّل داخل القائمة المسموحة في ملف المسار، ومعها هذا التقرير. `crates/bi-engine/` كما هو. لا مكتبة جديدة، ولا رمز خطأ جديد، و`Cargo.toml` و`Cargo.lock` و`ar.json` لم تتغير. لم يُفتح `target/metabase-export` ولا `target/metabase-import.md` ولا `target/trial.db`، ولم تُلمس الحاوية `mijhar-trial-db-mariadb-1` ولا الخادم على المنفذ 8080.

## شكل الحقل في الـAPI كما نُفّذ (للمسارين `multi-project-web` و`multi-project-import`)

**في الردود:** `GET /dashboards/:id` (كل عنصر في `widgets[]`) و`POST /admin/widgets` و`PUT /admin/widgets/:id`:

```jsonc
{ "id": 7, "dashboard_id": 1, "title": "…", "chart_type": "bar", "sql_query": "SELECT …",
  "visual_config": { … }, "position": 0, "width": 2, "height": 2, "project_id": 2 }
```

* `project_id` رقم دائماً، ولا يكون `null` ولا يغيب: هو المشروع الذي تقرأ منه البطاقة فعلاً، ولو كان مشروع اللوحة.
* يظهر للمدير ولغير المدير. `sql_query` كما كان: للمدير وحده.
* اللوحة ترجع كل بطاقاتها، ومنها ما لا يستطيع المستخدم تشغيله. المنع يظهر عند التشغيل فقط (`403` لتلك البطاقة).

**في جسم الطلب:** `POST /admin/widgets` و`PUT /admin/widgets/:id`:

* `project_id` اختياري. غيابه أو `null` = مشروع اللوحة.
* رقم مشروع اللوحة نفسه مقبول، ويُحفظ `NULL`، والرد يحمل الرقم.
* رقم مشروع آخر موجود: يُحفظ ويُرد كما هو. المشروع المعطّل مقبول عند الحفظ.
* مشروع غير موجود، أو قيمة ليست عدداً صحيحاً (`"beta"` أو `1.5`): `422 invalid_input`، ولا يُحفظ شيء.
* **تنبيه مهم:** `PUT` تعديل كامل. جسم بلا `project_id` يعيد البطاقة إلى مشروع اللوحة. الواجهة اليوم ترسل `PUT` بلا الحقل عند تغيير الترتيب أو العرض أو الارتفاع (`toWidgetUpdate` في `widgetList.ts`) وعند الحفظ من المحرر (`toWidgetBody` في `widgetInput.ts`). لم أعدّلهما لأن ملف المسار يسمح في الواجهة بإضافة الحقل إلى النوع والاختبارات فقط. على `multi-project-web` أن يرسل `project_id` البطاقة في الموضعين، وإلا ضاع مشروع بطاقة منقولة عند أول سحب لها. لا توجد اليوم بطاقة بمشروع آخر إلا إن كُتبت عبر الـAPI مباشرة.

**التشغيل والتصدير:** `POST /widgets/:id/run` و`POST /widgets/:id/export.csv` بلا تغيير في الجسم ولا في الرد.

* بطاقة من مشروع اللوحة: كما كانت.
* بطاقة من مشروع آخر، لغير المدير: يلزم فتح مجلد اللوحة، ومعه أي صف في `project_permissions` لمشروع البطاقة (لا يلزم `all_folders` ولا `can_browse_tables`)، والمشروع مفعّل. غير ذلك `403 forbidden`.
* مشروع البطاقة معطّل: `403 forbidden` لغير المدير، و`409 project_inactive` للمدير.
* صف لمشروع البطاقة وحده لا يفتح اللوحة: `403 forbidden`.

**حذف المشروع:** `DELETE /admin/projects/:id` لمشروع تقرأ منه بطاقة في لوحة مشروع آخر يرد `409` برمز `not_empty` (انظر الافتراض 1).

**في `bi-store` (لأداة النقل):**

* `WidgetInput.project_id: Option<i64>`. `None` أو مشروع اللوحة يُحفظان `NULL`. `dashboards::create_with_widgets` يطبّق القاعدة نفسها، لأنه صار يستدعي دالة الإدخال نفسها.
* `Widget.project_id: Option<i64>`: القيمة المخزّنة كما هي.
* `Widget::project_in(dashboard_project_id) -> i64`: الدالة الوحيدة التي تحسب المشروع الفعلي.
* `widgets::get` يرجع `WidgetInProject` وفيه `dashboard_project_id` (مشروع مجلد اللوحة) و`project_id` (المشروع الفعلي، محسوباً بالدالة أعلاه). **معنى `project_id` هنا تغيّر:** كان مشروع اللوحة وصار المشروع الفعلي.
* مشروع غير موجود في `create` أو `update` يرجع `StoreError::NotFound` (مفتاح أجنبي، كالتعامل مع لوحة غير موجودة).

## الاختبار الفاشل أولاً

**الشريحة 1 (المخزن):** كُتبت الاختبارات ثم شُغّل `cargo test -p bi-store` على الكود القديم. الفشل كان عند الترجمة، لأن الحقول نفسها غير موجودة:

```
error[E0560]: struct `WidgetInput` has no field named `project_id`     (مرتان)
error[E0609]: no field `dashboard_project_id` on type `WidgetInProject`
error[E0609]: no field `project_id` on type `Widget`
error: could not compile `bi-store` (test "dashboards") due to 1 previous error
error: could not compile `bi-store` (test "migrations") due to 2 previous errors
error: could not compile `bi-store` (test "widgets") due to 1 previous error
```

لم أرَ هذه الاختبارات تفشل وقت التشغيل، فقط وقت الترجمة.

**الشريحة 2 (الخادم):** `cargo test -p bi-server` على خادم الشريحة 1 (المخزن جاهز والخادم قديم): `test result: FAILED. 180 passed; 7 failed`.

* `routes::admin::widgets::tests::create_update_and_delete_a_widget`: الرد بلا `project_id`.
* `routes::dashboards::tests::viewer_gets_widgets_in_order_without_sql`: مفاتيح البطاقة بلا `project_id`.
* `a_viewer_runs_another_project_only_with_a_grant_on_it`: `left: 503, right: 403` (البطاقة وصلت المحرك بلا صلاحية مشروعها).
* `an_admin_runs_both_and_each_run_is_logged_with_its_project`: السجل `[(1, 1), (1, 2)]` بدل `[(1, 1), (2, 2)]`.
* `an_inactive_widget_project_stops_that_widget_alone`: `left: 503, right: 403`.
* `saving_a_widget_takes_an_optional_project_and_answers_the_one_in_use`: `left: Null, right: Number(1)`.
* `the_dashboard_names_the_project_each_widget_reads_from`: `[(1, Null), (2, Null)]`.

ثلاثة اختبارات جديدة نجحت على الكود القديم، وهذا متوقع: `a_widget_on_a_missing_project_is_invalid_and_nothing_is_saved` (الخادم القديم يرفض الحقل غير المعروف بالرمز نفسه)، و`a_project_read_by_a_widget_elsewhere_is_not_deleted` (المنع في المخزن، وقد دخل في الشريحة 1)، و`a_grant_on_the_widget_project_alone_does_not_open_the_folder` (يثبت أن القاعدة القديمة باقية). اختبار `rbac` الجديد كُتب مع الدالة، فلم يُرَ يفشل.

**الاختباران الحيّان:** شُغّلا على MySQL 8 مع ملفات الخادم الأربعة القديمة (`git stash` لها وحدها): `test result: FAILED. 0 passed; 2 failed`.

* `live::a_widget_runs_on_its_own_project_within_that_project_limits`: `left: 503, right: 200`.
* `live::changing_a_project_drops_what_its_widgets_on_other_dashboards_cached`: الرد `source_not_configured` بدل الصفوف.

## الملفات

**bi-store**

* `crates/bi-store/migrations/003_widget_project.sql` (جديد): نص القسم 6 حرفياً.
* `crates/bi-store/src/models.rs`: `Widget.project_id`، ودالة `Widget::project_in`، و`WidgetInProject` يحمل `dashboard_project_id` والمشروع الفعلي.
* `crates/bi-store/src/repos/widgets.rs`: `WidgetInput.project_id`. الإدخال والتعديل يكتبان `NULLIF(المشروع، مشروع اللوحة)`. دالة `insert` تقبل أي منفّذ، حتى تُستعمل داخل معاملة.
* `crates/bi-store/src/repos/dashboards.rs`: `create_with_widgets` يستدعي `widgets::insert` بدل تكرار جملة الإدخال.
* `crates/bi-store/src/repos/projects.rs`: تعليق `delete` فقط. المنع يأتي من `ON DELETE RESTRICT` والتحويل الموجود إلى `NotEmpty`.
* `crates/bi-store/tests/widget_project.rs` (جديد): 5 اختبارات: الحفظ والقراءة بمشروع آخر، والتطبيع إلى `NULL` في الإنشاء والتعديل، والقاعدة نفسها في `create_with_widgets`، ومشروع غير موجود، ورفض الحذف ثم نجاحه بعد حذف البطاقة.
* `crates/bi-store/tests/migrations.rs`: قاعدة عند `002` تُرقّى وبطاقاتها `NULL` ومشروعها الفعلي مشروع اللوحة.
* `crates/bi-store/tests/widgets.rs` و`tests/dashboards.rs` و`tests/query_logs.rs`: `project_id: None` في ما يبني `WidgetInput`.

**bi-server**

* `crates/bi-server/src/rbac.rs`: `can_run_widget` (مجلد اللوحة، ومعه ظهور مشروع البطاقة إن اختلف)، واختبارها.
* `crates/bi-server/src/routes/widgets.rs`: `Target::open` يقرأ مشروع البطاقة الفعلي، ومنه الـpool والحدود ومالك الكاش وصف السجل. مشروع اللوحة يُقرأ فقط حين يختلف، لفحص الصلاحية.
* `crates/bi-server/src/routes/admin/widgets.rs`: `project_id` في جسم الإنشاء والتعديل وفي `WidgetBody`. فحص وجود المشروع قبل الحفظ، والرد يُبنى من `widgets::get`.
* `crates/bi-server/src/routes/dashboards.rs`: كل بطاقة تُرد بمشروعها الفعلي عبر `Widget::project_in`. اختبار المفاتيح صار يتوقع `project_id`.
* `crates/bi-server/src/routes/mod.rs`: إعلان وحدة الاختبارات الجديدة.
* `crates/bi-server/src/routes/widget_project_tests.rs` (جديد): 8 اختبارات تكامل عبر الـrouter كاملاً.
* `crates/bi-server/src/routes/widget_project_tests/live.rs` (جديد): اختباران على القاعدة الحية (ميزة `live-db`).
* `crates/bi-server/src/test_support.rs`: `fixtures::sql_widget_on` لبطاقة من مشروع آخر، و`project_id` في ما يبني `WidgetInput`.

**غيرهما**

* `tools/metabase-import/src/convert.rs`: `project_id: None`. لا تغيير في السلوك.
* `frontend/src/api/types.ts`: `project_id: number` في `Widget`.
* `frontend/src/features/dashboards/grid.test.ts` و`editor/boardRow.test.ts` و`editor/widgetInput.test.ts` و`editor/widgetList.test.ts`: `project_id: 1` في ما يبني `Widget`.
* `docs/reports/multi-project-store.md`: هذا التقرير.

**إبطال الكاش والـpool:** لم يحتج تعديلاً في مساره. `query::forget_project` يبطل الكاش بحقل `Owner.project_id` ويغلق الـpool برقم المشروع، لا باللوحة. صار `Owner.project_id` مشروع البطاقة الفعلي، فتعديل مشروع يشمل بطاقاته في لوحات مشاريع أخرى. الاختبار الحي الثاني يثبت ذلك. مفتاح الكاش بقي (البطاقة + قيم الفلاتر)، وتعديل البطاقة يبطل نتيجتها كما كان.

## نتائج الفحوص

بعد الشريحة 2 وقبل دمج `main` (`just check` كاملاً، خرج بـ0):

| الفحص | النتيجة |
| --- | --- |
| `scripts/check-rules.sh --self-test` ثم `scripts/check-rules.sh` | نجحا |
| `cargo fmt --all -- --check` | نجح |
| `cargo clippy --workspace --all-targets -- -D warnings` | نجح. ونجح أيضاً مع `--features live-db` على `bi-server` |
| `cargo test --workspace` | نجح: `bi-server` 188، `bi-store` 56 (منها 5 جديدة في `widget_project` وواحد في `migrations`)، `bi-engine` 119 ومعها اختبارات التكامل، `metabase-import` 95 ومعها اختبارات التكامل |
| `npm run typecheck` | نجح |
| `npm run lint` | نجح |
| `npm run test` | نجح: 311 اختباراً |
| `npm run build` | نجح |

نتيجة `just check` بعد دمج `main` في آخر التقرير.

**القاعدة الحية (`scripts/test-db.sh`):** نجح على MySQL 8 وعلى MariaDB 11، كل الاختبارات لا الجديدة وحدها: `bi-engine` 131 واختبارات تكامله، و`bi-server` 202 على كل محرك. الاسم `COMPOSE_PROJECT_NAME=mijhar-mps-db`، والمنفذان `33341` و`33342` (انظر الافتراض 6). السكربت حذف الحاويتين عند خروجه.

**`just mem`** (macOS، `MEM_DB_URL` على MySQL 8.4 مؤقتة فيها `scripts/mem-seed.sql`، فالحمل مسار الاستعلام كاملاً، 60 ثانية هدوء):

```
reached the engine: 80; cache hits: 20 of 20; logged as truncated: 20
after start:             11.5 MB
after the load:          57.8 MB
after 60s quiet:         11.4 MB
budget:                50 MB, judged after the quiet period
result: load=query-mix start=11.5 peak=- quiet=11.4
OK
```

* كل الأصناف السبعة ردّت بالمتوقع (100 من 100).
* القياس على macOS يبيّن الاتجاه فقط (القسم 7، البند 12). **`just mem-linux` لم يُشغَّل:** ملف المسار يطلب `just mem`.
* لم أقس `main` قبل التغيير، فلا مقارنة قبل وبعد. التغيير في مسار التشغيل قراءة صف مشروع ثانٍ من SQLite حين يختلف مشروع البطاقة فقط، ولا مخزن جديد ولا كاش جديد.
* بعده حُذف `target/release` والحاوية `mijhar-mps-db-mem`.

## الافتراضات والأسئلة المفتوحة

1. **رمز رفض الحذف `not_empty` لا `conflict`.** ملف المسار يقول "يُرفض كما يُرفض حذف مشروع غير فارغ (`409 conflict`)". حذف المشروع غير الفارغ اليوم يرد `409` برمز `not_empty` (القسم 8)، فالتزمت بـ"كما يُرفض غير الفارغ": الحالة 409 والرمز `not_empty`. إن أُريد الرمز `conflict` فالتغيير سطر في `projects::delete`.
2. **مشروع غير موجود:** المخزن يرجع `NotFound` (التحويل الموجود للمفتاح الأجنبي)، والخادم يفحص المشروع قبل الحفظ ويرد `422 invalid_input` كما في القسم 8. لو حُذف المشروع بين الفحص والحفظ فالرد `404 not_found`.
3. **مشروع اللوحة معطّل ومشروع البطاقة مفعّل:** غير المدير `403` (لا يفتح المجلد). المدير يشغّل البطاقة، لأن التنفيذ على مشروعها وهو مفعّل، والمدير يفتح لوحة المشروع المعطّل أصلاً. الخطة لا تذكر هذه الحالة.
4. **الواجهة والبطاقة الممنوعة:** `GET /dashboards/:id` يرجع البطاقة لمن لا يملك صلاحية مشروعها، وتشغيلها يرد `403`. عرض ذلك للمستخدم على `multi-project-web`.
5. **اختبار الحدود على قاعدة حية واحدة:** `test-db.sh` يعطي رابطاً واحداً (`MIJHAR_TEST_URL`) و`env_url_key` فريد، والسكربت خارج ملفاتي، فلا مشروعان حيّان في اختبار واحد. الاختبار يضع اللوحة في مشروع بلا رابط وبحد 5000 صف، والبطاقة في المشروع الحي بحد صفّين: بطاقة المشروع الحي تُقطع عند صفّين وتُسجَّل `truncated` بمشروعها، وبطاقة اللوحة ترد `source_not_configured` وتُسجَّل بمشروع اللوحة. هذا يثبت أن الـpool والحدود والسجل من مشروع البطاقة، لكنه لا يعرض بطاقتين تنجحان بحدّين مختلفين في لوحة واحدة.
6. **تعارض منفذ:** المنفذ `33321` المكتوب في ملف المسار كانت تستعمله الحاوية `mijhar-clean-db-mysql-1` (ليست لي) حين بدأت. استعملت `33341` و`33342` ولم ألمس تلك الحاوية. ملف المسار خارج ملفاتي فلم أعدّله.
7. **`scripts/mem-load.sh` لم يُعدَّل** ويعمل كما هو، لأن `project_id` اختياري في الطلب.

## الدمج والتنظيف

* `git merge main` داخل الـworktree: بلا تعارض. `main` كان قد تقدّم بالخطة 2.14 وبمسار `web-clean`.
* أول `just check` بعد الدمج **فشل** في `npm run typecheck`: اختبار جديد من `web-clean` (`frontend/src/features/dashboards/DashboardScreen.test.tsx`) يبني `Widget` بلا `project_id`. أضفت `project_id: 1` فيه، وهو داخل المسموح (ما يبني البطاقة في الاختبارات).
* `just check` كاملاً بعد الإصلاح: خرج بـ0. `check-rules` نجح، و`fmt` و`clippy` نجحا، و`cargo test --workspace` نجح (`bi-server` 188، `bi-engine` 119، `metabase-import` 95، والباقي كما في الجدول أعلاه)، و`typecheck` و`lint` نجحا، و`npm run test` 318 اختباراً، و`npm run build` نجح.
* الدمج لم يُدخل تغييراً في Rust، فلم أُعد `scripts/test-db.sh` ولا `just mem` بعده.
* `git status --short` فارغ قبل `--ff-only`. الدمج في `main` بـ`--ff-only` هو الخطوة التالية لهذا الـcommit، ونتيجته في رد الإغلاق لا في هذا الملف.
* بعد الدمج يُحذف `target/` الخاص بالمسار. حاوياتي (`mijhar-mps-db-*` و`mijhar-mps-db-mem`) حُذفت كلها، ولم أشغّل خادماً يبقى.
