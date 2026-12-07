# تقرير إغلاق: store-layout

## الخلاصة
* حقلا الخطة 2.7 يعملان من SQLite حتى الـAPI وأداة نقل Metabase: `layout` لكل لوحة (`seamed` أو `spaced`) و`height` لكل بطاقة (من 1 إلى 3).
* ثلاث شرائح في ثلاثة commits: `44f5d85` (الترحيل والنماذج) و`e18c9e9` (الـAPI) و`caf241e` (نقل Metabase)، ثم `git merge main` بلا تعارض (دخل منه `mem-fix`).
* لا مكتبة جديدة، و`001_init.sql` لم يتغير، ولم يُلمس `query/` ولا `cleanup.rs` ولا `state.rs` ولا `main.rs` ولا `frontend/`.
* ملفان خارج حدود المسار، سطر واحد في كل منهما، بإذن المالك في المحادثة (البند 1 في آخر التقرير).

## ما تغيّر
* `crates/bi-store/migrations/002_layout.sql` (جديد): نص القسم 6 حرفياً، وتحققت بـ`diff` أنه يطابق الخطة.
* `crates/bi-store/src/models.rs`: `enum Layout { Seamed, Spaced }` بأسماء صغيرة في `sqlx` و`serde`، وحقل `layout` في `Dashboard` وصفه، و`height` في `Widget` وصفه.
* `crates/bi-store/src/repos/dashboards.rs`: `DashboardInput.layout` يُكتب في الإنشاء والتعديل، و`create_with_widgets` يكتب `height` لكل بطاقة.
* `crates/bi-store/src/repos/widgets.rs`: `WidgetInput.height` يُكتب في الإنشاء والتعديل، ووثيقة الدالتين تذكر قيد `CHECK` على `height`.
* `crates/bi-store/tests/migrations.rs` (جديد): ترقية قاعدة كتبها `001_init.sql` عبر `db::open`، وقيدا `CHECK` الجديدان.
* `crates/bi-store/tests/dashboards.rs`: اختبار `layout_round_trip`، وبطاقات الاختبار بارتفاع 3 (لا الافتراضي) و`content()` يقارن `height`.
* `crates/bi-store/tests/widgets.rs`: الارتفاع 3 عند الإنشاء ثم 1 عند التعديل.
* `crates/bi-store/tests/db.rs` (خارج الحدود): عدد الترحيلات المطبقة 2 بدل 1.
* `crates/bi-store/tests/query_logs.rs` (خارج الحدود): `height: 2` في `WidgetInput` واحد.
* `crates/bi-server/src/routes/admin/dashboards.rs`: `layout` في الرد وفي جسمي `POST` و`PUT` إلزامياً، و`validate` يمرره، واختبارات.
* `crates/bi-server/src/routes/admin/widgets.rs`: `HEIGHTS` بجانب `WIDTHS`، و`height` في الرد وفي جسمي `POST` و`PUT` إلزامياً، ويفحصه `validate`، واختبارات.
* `crates/bi-server/src/routes/dashboards.rs`: اختبار `GET` يتحقق من `layout` ومن مفتاح `height`، واختبار جديد ينشئ ثم يقرأ.
* `crates/bi-server/src/routes/widgets.rs`: `"height": 2` في جسم `PUT` داخل اختبار واحد.
* `crates/bi-server/src/test_support.rs`: اللوحات `Layout::Seamed`، والبطاقات `height: 2`، و`sql_widget` يحفظ ارتفاع البطاقة.
* `tools/metabase-import/src/export.rs`: `DashCard.size_y`، وفي التصديرات القديمة `sizeY`، مع اختبار.
* `tools/metabase-import/src/convert.rs`: `height(size_y)` مع تعليق يشرح السبب، و`widget()` يستعملها، واختبار للحدود.
* `tools/metabase-import/src/plan.rs`: اللوحة المنقولة `Layout::Seamed` مع تعليق السبب.
* `tools/metabase-import/src/report.rs`: `layout` في مدخل اختبار.
* `tools/metabase-import/tests/fixtures/export/dashboards/1.json`: ارتفاعات البطاقات المنقولة 4 و6 و8 و9، وصفوف ما تحتها أُزيحت حتى لا تتداخل.
* `tools/metabase-import/tests/import.rs`: اختبار جديد للشبكة (الموضع والعرض والارتفاع والشكل) فُصل من اختبار `apply`، لأن الدالة تجاوزت 60 سطراً.
* `docs/reports/store-layout.md`: هذا التقرير.

## التصميم ولماذا
* **`Layout` نوع مغلق** في `bi-store` بجانب `ChartType` وعلى طريقته. قيمة غير `seamed` و`spaced` في جسم الطلب يرفضها `serde`، فيرد `JsonBody` بـ`422 invalid_input`.
* **`height` رقم (`i64`) مثل `width`**، والتحقق منه في Rust في مكان واحد: `HEIGHTS` بجانب `WIDTHS` في `WidgetUpdate::validate`، ويمر به الإنشاء والتعديل معاً. المستودع لا يفحص، وقيد `CHECK` في القاعدة خط أخير، كما في `width`. الأداة لا تحتاج فحصاً: `height()` تعيد 1 أو 2 أو 3 دائماً.
* **الحقل الناقص أو غير المعروف** يرفضه `serde` (الحقول بلا `default`، والهياكل بـ`deny_unknown_fields`)، فيرد `422 invalid_input`. لا رمز خطأ جديد، فلا تغيير في `ar.json`.
* **قاعدة الارتفاع في النقل:** صفوف Metabase قصيرة: شبكته 24 عموداً، وبطاقة الرقم الجديدة فيه 3 صفوف، والرسم الخطي أو الأعمدة 6، والجدول 9. وفي `DESIGN.md` الصف الواحد لبطاقة KPI، والصفان للرسم، والثلاثة للجدول الطويل. الحدان 4 و8 يقعان بين تلك القيم، فتحتفظ كل بطاقة بدورها. الأرقام من شيفرة Metabase نفسها، قرأتها ولم أنسخ منها شيئاً (رخصتها AGPL).
* **اللوحة المنقولة `seamed`:** التصدير لا يحمل شيئاً عن المسافة بين البطاقات، فتأخذ اللوحة شكل مِجهَر الافتراضي.
* **الـcommit الأول قائم بذاته:** حتى الـcommit الثاني كان الـAPI يكتب قيمتي العمود الافتراضيتين، والأداة تكتب `height` 2. استبدلهما الـcommitان التاليان.

## الاختبارات الجديدة
| الاختبار | المكان | ما يثبته |
| --- | --- | --- |
| `kpi_widgets_get_one_row_and_dashboards_are_seamed` | `bi-store/tests/migrations.rs` | قاعدة عند `001_init.sql` فيها بطاقة `kpi` وبطاقة `line`. بعد `db::open`: الارتفاع 1 ثم 2، واللوحة `seamed` |
| `the_checks_reject_values_outside_their_range` | `bi-store/tests/migrations.rs` | قيد `CHECK` نفسه يرفض `height` 0 و4 و`layout` غير معروف (`CheckViolation`)، ويقبل 1 و3 و`spaced` |
| `layout_round_trip` | `bi-store/tests/dashboards.rs` | `spaced` في الإنشاء ثم `seamed` في التعديل |
| `unknown_or_missing_layout_is_invalid` | `routes/admin/dashboards.rs` | في `POST` و`PUT`: `layout` غير معروف أو ناقص يرد `422 invalid_input` |
| `height_outside_one_to_three_or_missing_is_invalid` | `routes/admin/widgets.rs` | في `POST` و`PUT`: `height` 0 أو 4 أو ناقص يرد `422`، والبطاقة المخزنة لم تتغير |
| `layout_and_height_read_back_as_written` | `routes/dashboards.rs` | إنشاء عبر الـAPI بـ`spaced` و`height` 3، ثم `GET /dashboards/:id` يعيدهما |
| `height_splits_metabase_rows_at_four_and_eight` | `metabase-import/src/convert.rs` | الحدود: 0 و3 و4 تصير 1، و5 و6 و8 تصير 2، و9 و20 تصير 3 |
| `apply_lays_the_cards_out_on_mijhar_grid` | `metabase-import/tests/import.rs` | الأداة على التصدير: ارتفاعات 4 و6 و8 و9 تصير 1 و2 و2 و3، واللوحة `seamed` |

## الفحوص (البند د)
| الفحص | النتيجة |
| --- | --- |
| `just check` كاملاً بعد `git merge main` | نجح (exit 0): check-rules (والاختبار الذاتي)، fmt، clippy، `cargo test` بـ391 اختباراً بلا فشل (`bi-store` 49، `bi-server` 180، `bi-engine` 119، `metabase-import` 43)، typecheck، lint، اختبارات الواجهة (179 في 28 ملفاً)، build |
| `just test-db` بـ`COMPOSE_PROJECT_NAME=mijhar-test-layout MYSQL_PORT=33131 MARIADB_PORT=33132` بعد الدمج | نجح على MySQL 8 وMariaDB 11: 346 اختباراً لكل منهما بلا فشل (`bi-engine` 154، `bi-server` 192) |
| `cargo clippy --workspace --all-targets --features bi-server/live-db -- -D warnings` | نجح، قبل `git merge main` |
| `just mem` | لم يُشغَّل: المسار لا يمس مسار الاستعلام (AGENTS هـ-4). تغييره في `routes/widgets.rs` سطر داخل اختبار |

## الافتراضات والأسئلة المفتوحة
1. **ملفان خارج الحدود بإذن المالك:** `crates/bi-store/tests/db.rs` يعدّ الترحيلات (1 صار 2)، و`crates/bi-store/tests/query_logs.rs` ينشئ `WidgetInput` لا يُترجم بلا `height`. بدونهما يفشل `cargo test`. اقتراح: أن يقارن `db.rs` العدد قبل إعادة الفتح وبعدها، فلا يحتاج كل ترحيل قادم إلى تعديله. لم أفعله، لأن الإذن كان لسطر واحد.
2. **حفظ اللوحات والبطاقات من الواجهة يرد `422` حتى الشريحة 6 في `web-design`:** الواجهة على `main` ترسل جسم اللوحة بلا `layout` وجسم البطاقة بلا `height`، والحقلان صارا إلزاميين. هذا مخطط في `docs/tracks/web-design.md` (الشريحة 6 تنتظر هذا الدمج)، لكنه يعني أن تُفتح تلك الشريحة قريباً.
3. **القيمة الافتراضية لـ`visual_config_json` في `001_init.sql` (`'{}'`) لا تُقرأ في `VisualConfig`**، لأن الحقل `y` إلزامي. لا أثر اليوم، فكل كتابة تمر بالمستودعات وتكتبه. لكن صفاً يُدرج مباشرة بلا هذا العمود لا يُقرأ (ظهر ذلك في أول نسخة من اختبار الترحيل). لم أغيره، فهو خارج المسار.
4. **أرقام Metabase في تعليق القاعدة** من شيفرته لا من وثائقه، وتختلف بين إصداراته: بطاقة الرقم كانت 6 في 3 ثم صارت 3 في 3، والارتفاع 3 في الحالتين. القاعدة نفسها من ملف المسار.
5. تقدّم الفرع أثناء العمل إلى `23298e0` (وثائق فقط) من خارج هذه المحادثة، ولا أثر له.
6. **التنظيف بعد الدمج مباشرة:** يُحذف `target/` الخاص بالمسار، و`frontend/node_modules` و`frontend/dist` اللذان أنشأهما `check-web` هنا. حاويات `test-db` وأحجامها حذفها سكربته. الصورتان `mysql:8.4` و`mariadb:11.4` كانتا قبلي ولم أحذفهما.
