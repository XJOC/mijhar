# تقرير إغلاق: role-server

المسار: `track/role-server`. الهدف (الخطة 2.28، القسم 7 البند 16 والقسم 8): الخادم يفحص "يبني" والأقفال ومنع SQL، ويفتح مسارات الأدوار والبناء. لا شاشة جديدة، ولا مكتبة جديدة، ولا ترحيل.

## ما صار يعمل

1. **الأدوار:** المدير يكتبها (`/admin/roles`) ويسندها (`role_id` في `/admin/users`). `/auth/me` و`/auth/setup` و`/auth/password` تعيد `role_id` و`role_name`. شاشة صلاحيات الشخص تأخذ `from_role`. و`GET /admin/folders/:id/viewers` يعيد من يرى المجلد.
2. **البناء:** من دوره "يبني" في مجلد ينشئ فيه وفيما تحته لوحات وتبويبات وبطاقات منشئ وبطاقات نص وعنوان، ويعدّلها ويرتّبها ويحذفها.
3. **لا SQL من غير المدير:** الخادم يكتب SQL بطاقة المنشئ من التعريف، ويرد `403 sql_not_allowed` على `sql_query` و`rows_sql` و`values_query` وعمود محسوب ليس في البطاقة المحفوظة بحروفه، ومعاينة `sql`.
4. **الأقفال:** رابط عام يقفل اللوحة وكل ما عليها. تنبيه يقفل بطاقته، وحذف التبويب الذي هي فيه، وحذف اللوحة. تقرير مجدول يقفل حذف اللوحة. الرمز `403 edit_locked`، ولا يُقفل على المدير شيء.
5. **ما يراه المستخدم:** `can_build` في الشجرة. و`can_build` و`lock` و`delete_lock` في اللوحة، و`locked` على كل بطاقة لمن يبني، و`builder` له. لا يصله `sql_query` ولا `rows_sql` ولا `alerts` ولا SQL قيم الفلتر، لا في القراءة ولا في رد الحفظ.

## ثغرة وجدتها وأُغلقت داخل المسار

مولّد SQL يضع الأسماء بين علامتي backtick، وهذا اقتباس في MySQL وMariaDB وحدهما. على قاعدة `postgres` يقرأ المحرك العلامة معاملاً، فيصير اسم الجدول الذي يكتبه من يبني نص SQL. كان الخادم يحفظ البطاقة بـ`201`. صار يرد `422 source_kind_unsupported` لكل قاعدة غير MySQL، ولمعاينة المدير بـ`builder` أيضاً (الخطة تقصر المنشئ على MySQL وMariaDB). الاختبار: `databases::no_sql_is_written_for_a_database_that_is_not_mysql`.

## ما تغيّر، ملفاً ملفاً

### المخزن (`crates/bi-store`)
* `src/repos/locks.rs` (جديد): ما ضبطه المدير على لوحة (رابط عام، تقرير، بطاقات عليها تنبيه) باستعلامين.
* `src/repos/mod.rs`: تصدير الوحدة.
* `src/repos/permissions.rs`: `active_users_holding`، استعلام واحد لمن يحمل منحة على أحد مجلدات.
* `src/repos/roles.rs`: `name_of`، و`Deserialize` على منح الدور (حقول غير معروفة مرفوضة).
* `src/repos/tabs.rs`: `dashboard_of`.
* `tests/locks.rs` (جديد): اختبارات ما سبق.

### الخادم (`crates/bi-server`)
* `src/rbac.rs`: البناء موروث من `build_folders`، و`reader`، ومن يكتب SQL، ومن يرى مجلداً.
* `src/rbac/locks.rs` (جديد): الأقفال، دوال خالصة.
* `src/error.rs`: `sql_not_allowed` و`edit_locked`.
* `src/routes/build.rs` (جديد): `BuildUser` يرفض من لا يبني قبل قراءة المسار والجسم، وفحص المجلد والقاعدة والقفل، ورفض SQL، وكتابته من التعريف.
* `src/routes/access.rs`: `browsable_project` انتقلت إليه من المستعرض، فيسأل البناء بها السؤال نفسه.
* `src/routes/admin/dashboards.rs`: البناء والقفل، وإبقاء استعلام قيم الفلتر ذي الاسم نفسه.
* `src/routes/admin/tabs.rs`: البناء وقفل اللوحة وقفل حذف التبويب.
* `src/routes/admin/widgets.rs`: المسارات الثلاثة تمر على قواعد من يبني، و`builder` و`locked` في رد البطاقة.
* `src/routes/admin/widgets/build.rs` (جديد): ما يُكتب من بطاقة من ليس مديراً.
* `src/routes/admin/widgets/tests.rs` (جديد): اختبارات البطاقات نُقلت من الملف نفسه.
* `src/routes/admin/arrangement.rs`: الترتيب لمن يبني بقفل اللوحة.
* `src/routes/admin/roles.rs` و`roles/tests.rs` (جديدان): مسارات الأدوار.
* `src/routes/admin/users.rs` و`users/role_id_tests.rs`: `role_id` مطلوب في الإضافة والتعديل، ويُمرر إلى المخزن.
* `src/routes/admin/permissions.rs`: `from_role`.
* `src/routes/admin/folders.rs`: `viewers`.
* `src/routes/admin/mod.rs`: تسجيل المسارات، وقائمة اختبار المدير صارت قائمتين (للمدير وحده، ومسارات البناء)، وأضيف إليها ما كان ناقصاً (البريد والتنبيهات وكلمة المرور وفك الربط).
* `src/routes/preview.rs`: `builder` بدل `sql`، و`widget_id`.
* `src/routes/dashboards.rs`: `can_build` و`lock` و`delete_lock` و`locked`.
* `src/routes/workspace.rs`: `can_build` في الشجرة.
* `src/routes/explorer/mod.rs` و`src/routes/mod.rs`: تبعاً لما سبق.
* `src/auth/mod.rs` و`signin.rs`: `role_id` و`role_name`.
* `src/routes/build_tests/` (جديد): اختبارات الرفض والقبول.
* `src/routes/workspace/upgrade_tests.rs` (جديد): الشجرة نفسها بعد `011`.
* `src/test_support/roles.rs` و`locks.rs` (جديدان)، و`mod.rs` و`fixtures.rs`.

### الواجهة
* `src/api/types.ts`: `role_id` في المستخدم وجسمي إضافته وتعديله.
* `src/features/admin/users/userInput.ts` واختباره: التعديل يبقي الدور، ويحذفه حين يصير الشخص مديراً.
* `src/i18n/ar.json` و`en.json`: `errors.sql_not_allowed` و`errors.edit_locked`.

### الوثائق
* `docs/progress.md` وهذا التقرير.

## اختبارات الرفض، لكل صلاحية (الثمانية في القسم 7 البند 16)

الملفات في `src/routes/build_tests/` ما لم يُذكر غيرها.

| # | الصلاحية | الاختبار |
| --- | --- | --- |
| 1 | مشاهد بلا دور، ودور يشاهد فقط: `403` على كل مسار بناء ومعاينة | `access::without_a_build_grant_every_build_route_is_forbidden` |
| 2 | البناء في المجلد وتحته، لا المجاور ولا الأب، ولا النقل إليهما | `access::building_reaches_the_folder_and_what_is_under_it`، `building_stops_at_the_folder_beside_and_the_folder_above`، `a_dashboard_moves_only_between_folders_the_builder_builds_in`، `a_grant_taken_back_ends_building_at_once` |
| 3 | لا SQL من غير المدير، وما حُفظ لا يحويه | `sql::` كله، و`databases::no_sql_is_written_for_a_database_that_is_not_mysql` |
| 4 | بلا منحة القاعدة: الفهرس والصفوف والمعاينة وحفظ تعريف جديد | `databases::its_tables_previews_and_new_questions_are_forbidden`، `a_question_on_it_keeps_its_looks_only`، `a_database_that_is_off_takes_no_new_question` |
| 5 | المشاهدة من الدور، وزوالها من الطلب التالي | `views::a_role_runs_what_its_folders_hold_until_it_is_taken_back` |
| 6 | الأقفال الثلاثة | `locks::` كله، و`rbac::locks::tests` |
| 7 | من يبني `403` على كل `/admin/*` آخر | `admin::tests::a_builder_is_forbidden_on_every_admin_route_but_the_build_routes` |
| 8 | مدير ومشاهد من قبل الترحيل يريان الشجرة نفسها | `workspace::upgrade_tests::an_admin_and_a_viewer_see_the_same_tree_after_it` |

## الفحوص

بعد دمج `main` (b848695):

| الفحص | النتيجة |
| --- | --- |
| `just check` | نجح: 1487 اختبار Rust، و1605 اختبارات واجهة، و`fmt` و`clippy -D warnings` و`typecheck` و`lint` و`build` و`check-rules` |
| `just mem` | نجح على macOS: عند البدء 13.6 MB، وبعد الحمل 84.1 MB، وبعد 60 ثانية هدوء 14.1 MB (الميزانية 50). macOS لا يعطي `VmHWM`، فالذروة المسجلة هي قراءة ما بعد الحمل. `just mem-linux` لم يُشغَّل |
| تشغيل حي | خادم على 8221 بمخزن مؤقت وMySQL 8.4 مؤقتة على 33551: 31 خطوة بالـAPI نجحت كلها. من يبني أنشأ لوحة وبطاقة منشئ فرجعت من MySQL `[[5, "18.75"]]`، ورُفض منه SQL اليدوي |
| `just test-db` | لم يُشغَّل: لا تغيير في المحرك |

**الأداء:** استعلاما الصلاحيات كما هما، وعدد استعلامات الشجرة لم يتغير. أقفال اللوحة استعلامان لمن يبني وحده. `viewers` استعلام واحد للمستخدمين مع قراءة الشجرة.

## ما تحتاجه شاشات الواجهة

* **أنواع ناقصة في `types.ts`:** `role_id` و`role_name` في `Me`، و`can_build` في مجلد الشجرة، و`can_build` و`lock` و`delete_lock` في اللوحة، و`locked` في البطاقة، و`from_role` في الصلاحيات، ونوع للدور المكتوب (الاسم `Role` مأخوذ لـ`admin` و`viewer`).
* **`User.role_id` اختياري الآن،** حتى لا تُعدَّل بيانات اختبارين في `features/mail` خارج حدود المسار. اجعله إلزامياً مع تعديلهما.
* **ما يرسله من يبني:** `sql_query` فارغاً و`rows_sql` `null`. و`filters[].values_query` `null` أو غائباً: القراءة تعيد له `{ project_id }` بلا `sql`، فإن أعاده كما هو رُفض.
* **المعاينة:** `builder` بدل `sql`، ومعه `widget_id` عند تعديل بطاقة، وإلا رُفضت أعمدتها المحسوبة.
* **بطاقة SQL:** `project_id` نفسه و`builder` `null`. وبطاقة منشئ على قاعدة لا يتصفحها: التعريف كما وصل حرفياً.
* **المنشئ** يُعرض على قواعد MySQL وMariaDB وحدها.
* **بدل `role === 'admin'`** في الملفات المذكورة في `docs/design/roles.md` (البند 6): `can_build` من الشجرة أو اللوحة.
* **اختيار المستلمين:** `GET /admin/folders/:id/viewers` بدل حساب `eligibility` في `features/mail`.

## قرارات وافتراضات

1. **الترتيب يتبع قفل اللوحة وحده** (القسم 8: "بقواعدها وقفلها")، فيحرّك من يبني بطاقة عليها تنبيه ويغيّر حجمها، ولا يغيّر ما تقرؤه.
2. **النقل** إلى أي مجلد يبني فيه، ولو في مشروع آخر.
3. **حذف تبويب مع `move_to`** مسموح وفيه بطاقة تنبيه، لأنها لا تُحذف.
4. **بطاقة المنشئ** يحوّلها من يبني إلى نص (كحذفها وإنشاء نص). بطاقة SQL لا تتحول.
5. **على بطاقة SQL:** تغيير قاعدتها `403 forbidden`، وإرسال `builder` لها `422 invalid_input`.
6. **`locked`** يصل من يبني على كل بطاقة (`true` أو `false`)، ويغيب في رد الحفظ وعن غيره.

## إضافة: ما يعتمد عليه SQL المدير وإعداداته (القسم 7 البند 16)

لغير المدير وحده، والرمز `403 edit_locked`، وبعد فحص الصلاحية وقبل فحص SQL:

1. لوحة عليها تنبيه أو تقرير مجدول لا تُنقل. الاختبار: `guards::a_dashboard_with_an_alert_or_a_report_does_not_move`.
2. فلتر محفوظ لا يُعدَّل ولا يُحذف حين في اللوحة بطاقة SQL أو تنبيه أو تقرير، وفلتر له استعلام قيم في كل حال. إضافة فلتر وإعادة ترتيب الفلاتر مسموحتان. الاختبارات: `guards::existing_filters_are_locked_by_a_sql_card_an_alert_or_a_report`، و`pairing_a_locked_date_filter_is_a_change`، و`a_filter_with_a_values_query_is_locked_on_any_dashboard`، و`filters_are_the_builders_while_nothing_of_the_admins_depends_on_them`.
3. بطاقة لها `rows_sql` لا تتغير قاعدتها، ولا تتحول إلى نص لأن التحويل يفقد القاعدة. الاختبار: `guards::a_card_with_a_rows_source_keeps_its_database`.
4. `GET /dashboards/:id` يعيد `filters_locked`: `true` لمن يبني حين ينطبق شرط اللوحة في البند 2، و`false` لغيره. لا يعبّر عن فلتر استعلام القيم وحده (تعرفه الواجهة من `values_query`)، ولا عن الرابط العام (من `lock`). الاختبار: `guards::the_dashboard_says_when_its_filters_are_locked`.

**ما تغيّر:** `rbac/locks.rs` (القرارات الأربعة)، و`bi-store/src/repos/locks.rs` (هل في اللوحة بطاقة SQL، بعدد الاستعلامات نفسه)، و`routes/admin/dashboards.rs` و`admin/widgets/build.rs` و`routes/dashboards.rs`، و`build_tests/guards.rs` (جديد)، ونص `errors.edit_locked` في اللغتين صار يشمل ما كتبه المدير بـSQL. اختباران سابقان كانا ينقلان بطاقة لها `rows_sql` بين قاعدتين صارا على بطاقة بلا مصدر صفوف.

**الفحوص** بعد دمج `main` (0ae94cc): `just check` نجح: 1498 اختبار Rust، و1648 اختبار واجهة، و`check-rules`. `just mem` لم يُعَد: لم يتغير مسار الاستعلام.

## أسئلة مفتوحة

الأسئلة الأربعة التي كانت هنا (النقل، وتعديل الفلاتر، و`allowed_values`، وقاعدة بطاقة لها `rows_sql`) أغلقتها الإضافة أعلاه. الباقي:

1. **`rows_sql` يقرأ فلاتر اللوحة** (`drill.rs` يملؤه بقيمها)، وشرط البند 2 لا يعدّ بطاقة لها `rows_sql`. فلوحة بطاقاتها كلها من المنشئ، ولإحداها مصدر صفوف كتبه المدير، يعدّل من يبني فلاترها أو يحذفها، فتتغير الصفوف التي يعيدها SQL المدير. إن أريد قفلها فهو شرط رابع في البند 2.
2. **سؤال `role-store` باقٍ:** ترتيب بعمود مع تلخيص يقبله الخادم وترفضه MySQL عند التشغيل.
