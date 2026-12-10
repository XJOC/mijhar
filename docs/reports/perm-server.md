# تقرير إغلاق: perm-server

المسار: `track/perm-server`. الهدف (الخطة 2.32): دور واحد لكل شخص فيه كل الصلاحيات، في المخزن والخادم. لا مكتبة جديدة، ولا واجهة، ولا رمز خطأ جديد (فلا سطر ترجمة).

**تغيير أثناء العمل (المالك، عبر المدير، `1f06129`):** `015` لا ينقل المنح الشخصية ولا يصنع أدوار "صلاحيات …". المدير على دور المدير، وصاحب الدور المكتوب على دوره، والباقي على "مشاهد". كنت قد بنيت النقل قبل الرسالة (`eb6ae42`) ثم أزلته (`9092c46`).

## يقرأه perm-web أولاً

الواجهة الحالية تُبنى وتمر اختباراتها، لكنها لا تناسب الخادم الجديد. **لا إصدار قبل دمج perm-web.**

1. **خطر فقد بيانات:** المحرر الحالي يرسل لغير المدير `rows_sql: null`. صاحب دور يستخدم القاعدة صار `null` منه يعني الحذف (القسم 8)، فيمحو مصدر صفوف البطاقة بحفظ عادي. على perm-web أن يعيد `rows_sql` كما وصله لمن يستخدم القاعدة.
2. المحرر الحالي يرسل لغير المدير `sql_query` فارغاً. على بطاقة SQL لمن يستخدم قاعدتها يرد الخادم `422`: يُرسل النص كما وصل. بطاقة المنشئ تبقى `sql_query` فارغاً.
3. `preview-sql` صار يرفض `widget_id` (`422`). المحرر الحالي يرسله حين يعاين غير المدير بطاقة محفوظة.
4. `POST` و`PUT /admin/users`: الجسم `role_id` بلا `role` (و`role` يرد `422`). `role_id` و`role_name` في `/auth/me` لم يعودا `null`.
5. `/admin/permissions` حُذفت (`404`). `GET /admin/roles` يضيف `is_admin`، ودور المدير أولها.
6. استعلام قيم الفلتر: من لا يستخدم قاعدته يرسل الفلتر بلا `values_query` فيبقى المحفوظ. من يستخدمها: غيابه يحذفه.

## ما صار يعمل

* **دور واحد:** `015_roles_only.sql`، و`user_roles`، ودور المدير `roles.is_admin`. و`role` يُشتق في view واحد (`user_accounts`) يقرأ منه كل من يقرأ مستخدماً. دور المدير لا يُعدَّل ولا يُحذف (`409`). حد الأدوار 500.
* **"يستخدم القاعدة":** دالة واحدة (`rbac::uses_database`: منحة في الدور والقاعدة مفعّلة) للتصفح والمنشئ وSQL. من يبني ويستخدمها يكتب بطاقة SQL ومصدر الصفوف واستعلام القيم والأعمدة المحسوبة ويعاين. SQL سؤال المنشئ يكتبه الخادم.
* **قراءة SQL:** المدير، ومن يبني ويستخدم قاعدة البطاقة (`rbac::reads_sql`).
* **قفل SQL:** `DashboardLocks.sql_databases` بدل علم واحد.
* **المجلدات لمن يبني:** إنشاء وتسمية وترتيب ونقل وحذف الفارغ تحت ما يبني فيه. المجلد الممنوح والمشروع ليسا له. مجلد تحته لوحة مقفلة النقل، في أي عمق، لا يُنقل.

## الأداء

* مسار التشغيل بعدد الاستعلامات نفسه: الجلسة استعلام واحد (صار عبر الـview، و`EXPLAIN QUERY PLAN` يبيّن بحثاً بالفهارس في الجداول الأربعة)، والصلاحيات استعلامان، والشجرة واحد. (من قراءة الكود، لا عدّاد على `run`.)
* `/auth/me` نقص استعلاماً. نقل المجلد ثلاثة استعلامات مهما كثرت اللوحات. لا استعلام لكل بطاقة ولا لكل مجلد. اختبارا عدّ استعلامات الشجرة والبحث يمران.

## انحرافات واختيارات

1. `GET /admin/folders` لمن يبني: "ما في شجرته" قرأته شجرة `/workspace/tree` نفسها (ما يراه، وأسماء الطريق إليه)، لا ما يبني فيه وحده.
2. على قاعدة لا يستخدمها: نوع النقر يبقى المحفوظ في كل بطاقة (نص العقد). كان يُترك لمن يبني على بطاقة منشئ بلا مصدر صفوف.
3. "تغيير القاعدة يلزمه القديمة والجديدة": بطاقة منشئ على قاعدة لا يستخدمها لم تعد تُنقل إلى قاعدته ولا تتحول إلى نص (كان مسموحاً في 2.28). حذفها مسموح.
4. إرسال استعلام قيم على قاعدة لا يستخدمها يرد `sql_not_allowed` لا `edit_locked`، ولو كان الفلتر مقفلاً: القفل لا يعدّه تغييراً لأنه لن يُحفظ.
5. `user_accounts` view غير مذكور في القسم 6: هو طريقة "`role` يُشتق ولا يُخزَّن". مستخدم بلا صف في `user_roles` لا يُقرأ أصلاً (يفشل مغلقاً). كل كتابة تضع الدور في المعاملة نفسها.
6. أُزيل `require_saved_expressions` و`database_locked`: يغنيان عنهما شرط استخدام القاعدة، وشرط القديمة والجديدة.

## ما تغيّر، ملفاً ملفاً

### `crates/bi-store`
* `migrations/015_roles_only.sql` (جديد): الترحيل، والـview.
* `src/models.rs`: `User.role_id` و`role_name`، و`DatabaseGrant`، و`UserPermissions` من الدور وحده.
* `src/repos/users.rs`: القراءة من `user_accounts`، و`create` بـ`role_id`، و`create_admin`، والكتابة مع الدور في معاملة.
* `src/repos/permissions.rs`: منح الدور وحده، وحُذفت دوال المنح الشخصية.
* `src/repos/roles.rs`: `is_admin`، وحمايته، وحد 500، والاسم المحجوز `admin` وحده.
* `src/repos/locks.rs`: قواعد SQL في اللوحة، و`in_folders`.
* `src/repos/sessions.rs` و`alerts/recipients.rs` و`reports/mod.rs`: القراءة من الـview.
* `tests/roles_only_migration.rs` (جديد). `tests/permissions.rs` (حُذف).
* `tests/{common/mod,users_sessions,roles,role_permissions,locks,db,migrations,roles_migration,split_migration,alerts,reports,public_links}.rs`: على الشكل الجديد.

### `crates/bi-server`
* `src/rbac.rs`: `uses_database` و`reads_sql`، وحُذف `writes_sql`.
* `src/rbac/locks.rs`: قفل SQL بالقواعد، و`kept_query`.
* `src/routes/build.rs`: `BuildUser` يعرف ما يستخدمه، والمجلد الذي يديره، وقفل نقل المجلد.
* `src/routes/admin/widgets/build.rs`: ما يُكتب من بطاقة غير المدير.
* `src/routes/admin/widgets.rs`: `sql_query` و`rows_sql` لمن يقرؤهما.
* `src/routes/admin/dashboards.rs`: استعلام القيم حسب قاعدته.
* `src/routes/dashboards.rs`: SQL كل بطاقة وفلتر حسب قاعدته.
* `src/routes/preview.rs`: `sql` أو `builder` لمن يستخدم القاعدة، بلا `widget_id`.
* `src/routes/admin/folders.rs`: لمن يبني.
* `src/routes/admin/users.rs` و`roles.rs` و`mod.rs`: `role_id`، و`is_admin`، وحذف مسارات الصلاحيات.
* `src/routes/admin/permissions.rs` (حُذف).
* `src/routes/access.rs` و`explorer/mod.rs` و`explorer/names.rs` و`me.rs` و`search.rs` و`workspace.rs`: "يستخدم" بدل "يتصفح".
* `src/auth/mod.rs` و`signin.rs`: الدور يأتي مع المستخدم.
* `src/cli.rs`: `create-admin` على دور المدير.
* `src/test_support/{fixtures,mod,roles}.rs`: المساعدات على الأدوار (منحة المستخدم في دور له وحده).
* `src/routes/build_tests/{access,cards,databases,guards,mod,preview,sql,views}.rs`، و`folders.rs` و`sql_used.rs` (جديدان).
* `src/routes/workspace/upgrade_tests.rs`: قاعدة على 014 تُرحَّل وتُفتح. `split_tests.rs` (حُذف).
* بقية ملفات الاختبار (`auth/{dev_login,identity,session}.rs` و`backup.rs` و`alerts/live_tests` و`reports/{tests,live_tests}` و`routes/admin/{alerts,schedules}` و`users/role_id_tests.rs` و`roles/tests.rs` و`tests/public_links.rs`): على المساعدات الجديدة.

### `tools/metabase-import`
* `tests/mailings.rs` و`mailings_options.rs`: إنشاء المستخدمين. كود الأداة لم يتغير.

## الاختبارات الإلزامية التسعة (القسم 7 البند 16)

| # | الاختبار (`routes/build_tests/` ما لم يُذكر غيرها) |
| --- | --- |
| 1 | `access::without_a_build_grant_every_build_route_is_forbidden`، و`folders::folders_are_listed_and_changed_by_a_build_grant_alone` |
| 2 | `access::building_reaches…` و`building_stops…`، و`folders::` (الممنوح والمجاور والأب والمشروع والنقل) |
| 3 | `sql::a_builder_writes_no_card…` و`a_builder_neither_previews_lists_nor_reads…` |
| 4 | `sql_used::` الثلاثة |
| 5 | `access::without_a_build_grant…` (محلل يستخدم القاعدة)، و`sql::using_a_database_without_building_only_browses_it` |
| 6 | `views::a_role_runs_what_its_folders_hold_until_it_is_taken_back` |
| 7 | `locks::`، و`guards::` (النقل والفلاتر)، و`folders::a_folder_holding_a_dashboard_that_does_not_move_stays` |
| 8 | `routes::admin::tests::a_builder_is_forbidden_on_every_admin_route_but_the_build_routes` |
| 9 | `admin::roles::tests::the_admin_role_is_neither_changed_nor_deleted`، و`bi-store/tests/roles.rs` |

## اختبارات حُذفت أو تغيّر معناها، بسببها

**المنح الشخصية أُلغيت (2.32):** `bi-store/tests/permissions.rs` (`grant_read_and_revoke_both_kinds`، `duplicate_or_missing_grants`، `deleting_a_folder_or_a_database_takes_its_grants`)، و`admin/permissions.rs` (`grant_read_and_revoke_both_kinds`، `the_grants_of_the_role_are_listed_apart`، `repeated_grants_conflict_and_missing_things_are_not_found`)، و`own_grants_alone_are_what_they_were_and_build_nowhere`، `both_sides_join_with_each_folder_and_database_once`، `a_role_alone_grants_its_rows_and_never_shows_as_the_persons_own`.

**المنح لا تُنقل (تغيير المالك):** `split_tests.rs` (`every_user_sees_and_browses_what_they_did_before`، `the_board_decides_who_runs_a_card_and_a_database_that_is_off_says_so`؛ تشغيل القاعدة المطفأة مغطى في `widget_project_tests` و`rbac`). `an_admin_and_a_viewer_see_the_same_tree_after_it` و`added_after_the_split_it_leaves_everyone_with_what_they_had` حل محلهما ما يثبت السقوط.

**العمودان `users.role` و`role_id` أُزيلا:** `the_schema_gives_a_written_role_to_viewers_only`، `a_change_keeps_the_role_it_sends_and_null_removes_it`، `a_role_that_cannot_be_held_is_invalid`.

**"المدير وحده يكتب SQL" أُلغيت:** `only_an_admin_writes_sql`، `card_sql_and_rows_sql_are_refused_on_every_kind_of_card`، `a_values_query_is_refused_and_the_saved_one_stays`، `an_expression_the_saved_card_does_not_have_is_refused`، `a_kept_expression_keeps_its_database_and_table`، `the_expression_is_refused_before_the_definition_is_judged`، `a_preview_takes_no_sql_from_a_builder`، `a_saved_expression_stays_with_its_card`، `a_card_lends_its_expressions_only_on_its_database_and_table`، `a_preview_names_only_a_card_the_builder_builds`. حلت محلها اختبارات الرفض والقبول بالقاعدة.

**قاعدة "بطاقة لها مصدر صفوف تبقى على قاعدتها" حل محلها "القديمة والجديدة":** `a_rows_source_keeps_its_database`، `a_card_with_a_rows_source_keeps_its_database`.

**أدوار وأسماء:** `the_names_of_the_built_in_roles_are_taken` ("مشاهد" و`viewer` صارا عاديين)، `the_instance_holds_100_roles_at_most` (500)، `one_roles_grants_read_alone` و`a_role_gives_its_name_alone` (الدالتان حُذفتا).

**أُعيدت تسميتها لمعناها الجديد:** `the_list_is_by_name…`، `browsing_takes_a_grant…`، `me_and_a_password_sign_in_name_the_written_role`، `a_preview_takes_a_question_from_a_builder_and_an_admin`، `a_query_card_of_a_builder_needs_a_question`، `the_click_on_the_admins_sql…`، `a_card_counts_when_it_holds_sql_the_admin_wrote`، وأربعة اختبارات "the admin's SQL" في القفل. واختباران عُدّلا بمكانهما: `a_changed_question_is_written_again_and_the_rows_source_stays` (يرسل `rows_sql` ليبقى)، و`a_question_on_it_keeps_its_looks_only` (النقل يلزمه القاعدتان).

## الفحوص

بعد دمج `main` (`1f06129`):

| الفحص | النتيجة |
| --- | --- |
| `just check` | نجح: `check-rules`، و`fmt`، و`clippy -D warnings`، و1618 اختبار Rust، و`typecheck` و`lint`، و1903 اختبارات واجهة، و`build` |
| `clippy` بميزتي `dev-login` و`live-db` | نجح |
| اختبارات `bi-server` بميزة `live-db` على MySQL 8.4 (33611) | نجحت (793). على MariaDB وPostgreSQL لم تُشغَّل |
| `just test-db` | لم يُشغَّل: المحرك لم يتغير |
| `just mem` | لم يُشغَّل: لا تغيير في `bi-engine` ولا `bi-server/src/query` |

## تجربة بيانات التجربة

نسخة من `trial.db` في مجلد مؤقت (لا ملف `-wal` بجانب الأصل وقت النسخ، والأصل لم يُفتح)، وخادم على 8271:

* من المخطط 10 إلى 15، و`foreign_key_check` فارغ، و`integrity_check` سليم.
* بصمة صفوف اللوحات (13) والبطاقات (390) والتبويبات والقواعد (6) والمستخدمين وغيرها مطابقة قبل وبعد. المجلدات 6 صارت 9 (جذور المشاريع من `014`)، و284 بطاقة أخذت قاعدة لوحتها.
* المدير يدخل مديراً (دور "مدير"). عيّنت له كلمة مؤقتة **في النسخة** بـ`set-password`. يرى 3 مشاريع و13 لوحة، وبطاقات أكبر لوحة (96) كلها بـ`sql_query`.

## التشغيل الحي

MySQL 8.4 مؤقتة على 33611 بقاعدتين ولكل منهما مستخدم قراءة، و50 خطوة بالـAPI نجحت كلها: من يستخدم `shop` يعاين SQL ويحفظ بطاقة وعموداً محسوباً واستعلام قيم وتعمل، ولا يصل إلى `hr` (`403`، وبـSQL من `shop`: `sql_foreign_database`)، و`DELETE` و`SLEEP` مرفوضان. من يبني ولا يستخدمها: `403` على المعاينة والحفظ ولا يرى SQL. ونقله إلى "مشاهد" يسري من الطلب التالي ولو كانت النتيجة في الكاش. السجل بلا أخطاء ولا SQL ولا كلمات.

## أسئلة مفتوحة

1. **الحارس ومن يكتب SQL غير المدير:** بقراءة `bi-engine/src/guard.rs` (لم أجربه) يمرّ `SELECT @@datadir` و`CURRENT_USER()`، فيعرف من يستخدم القاعدة اسم مستخدم القراءة ومتغيرات الخادم. الحد الحقيقي (مستخدم القراءة) لا يتأثر. إن أريد منعه فمسار على المحرك.
2. **قفل النقل لا يشمل** استعلام قيم الفلتر ولا العمود المحسوب في بطاقة منشئ على قاعدة لا يستخدمها: العقد يذكر بطاقة SQL ومصدر الصفوف وحدهما.
3. اختبار تراجع الترحيل عند مفتاح مكسور أُزيل مع تبسيط الاختبار بطلب المدير. كان قد نجح في `eb6ae42`، وأمر الفحص في الترحيل لم يتغير.
