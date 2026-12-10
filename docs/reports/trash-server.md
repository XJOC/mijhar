# تقرير: trash-server

المهملات (الخطة 2.37): المخزن والخادم وأداة النقل.

**لا إصدار بين دمج هذا المسار ودمج `trash-web`.** الحذف في الواجهة الحالية صار ينقل إلى مهملات لا صفحة لها، ونصه ما زال يقول "لا يمكن التراجع".

## ما صار يعمل
حذف اللوحة أو السؤال المحفوظ ينقله إلى المهملات، فيغيب عن كل مسار، ومنها يُستعاد كما كان أو يُحذف نهائياً (بالـAPI وحده).

## ما تغيّر
| الملف | ما فيه |
| --- | --- |
| `crates/bi-store/migrations/020_trash.sql` | العمود `trashed_at`، والجدولان صارا `*_all`، والاسمان القديمان view للحيّ (كما في القسم 6) |
| `crates/bi-store/src/repos/trash.rs` | جديد: النقل، والاستعادة، والحذف النهائي، والقائمة باستعلام واحد، وما تقرؤه أداة النقل |
| `repos/mod.rs` | سطر الوحدة |
| `repos/dashboards.rs` | الكتابة على `dashboards_all`، وحذف `delete` |
| `repos/questions/content.rs` و`place.rs` | الكتابة على `_all` |
| `repos/questions/write.rs` | الكتابة على `_all`، وحد 5,000 يعدّ المهملات، وحذف `delete` |
| `repos/questions/mod.rs` | `dashboards_of` يعيد معه عدد لوحاته في المهملات |
| `repos/widgets/write.rs` | `create_in` و`delete` للوحة حيّة وحدها |
| `repos/locks.rs` | `in_folders` يقرأ `_all` |
| `repos/public_links.rs` | `find_by_hash` يربط `dashboards` |
| `repos/reports/mod.rs` | `get` و`list` بنص ربط واحد، و`count` |
| `repos/reports/runs.rs` و`repos/alerts/checks.rs` | `due` يستبعد ما في المهملات داخل `WHERE` قبل `LIMIT` |
| `repos/alerts/mod.rs` | `count` |
| `repos/favorites.rs` | حد 50 يعدّ الحيّ |
| `repos/query_logs/plan_tests.rs` | اختبار خطة ربط السجل |
| `crates/bi-store/tests/trash_migration.rs` و`trash.rs` و`trash_reach.rs` و`trash_common/mod.rs` | اختبارات جديدة |
| بقية `crates/bi-store/tests/*` | الكتابة الخام على `_all`، والحذف القديم صار "ينقل ثم يحذف نهائياً"، وقائمة الجداول في `db.rs` |
| `crates/bi-server/src/routes/admin/trash.rs` | جديد: المسارات الثلاثة، ودالة صلاحية واحدة للاستعادة والحذف النهائي، وقفلها `delete_lock` |
| `routes/admin/trash/tests/` | اختبارات جديدة: "يغيب ثم يعود"، والصلاحيات، والقائمة، والأسئلة، وما تمسكه المهملات |
| `routes/admin/mod.rs` | المسارات، وثلاثة منها في `BUILD_ROUTES` |
| `routes/admin/dashboards.rs` و`questions.rs` | `DELETE` ينقل |
| `routes/questions.rs` | `trashed_dashboards` |
| `routes/build.rs` | `built_folders` |
| اختبارات قائمة في `bi-server` | الكتابة الخام على `_all`، وما كان يتوقع حذفاً نهائياً صار ينقل ثم يحذف |
| `tools/metabase-import/src/store.rs` | `existing` يقرأ المهملات: عناوين اللوحات، والأسئلة بعد الحيّة، وعددها في الحد |
| `src/plan/matching.rs` | `HeldQuestion.trashed`، والحيّ يسبق |
| `src/plan/questions.rs` و`report/questions.rs` | `Apart::Trashed` وسطره "سؤالها في المهملات" |
| `src/mailings/*` و`report/mailings.rs` | لا تنبيه ولا اشتراك على لوحة في المهملات، وحدّا التنبيهات والتقارير يعدّان ما فيها |
| `tools/metabase-import/tests/trash.rs` | اختبار جديد. وبقية اختبارات الأداة: الكتابة الخام على `_all` |

## حيث خرجت عن حرف العقد
1. `dashboards::update` يشترط `trashed_at IS NULL`: الكتابة صارت على `_all`، وبدون الشرط يُعدَّل صف في المهملات إن سبقه النقل بين فحص المسار والكتابة.
2. أداة النقل تعدّ كل التنبيهات والتقارير (`alerts::count` و`reports::count`). قائمتاهما صارتا تخفيان ما على لوحة في المهملات، فلولا ذلك يفشل النقل كله بـ`conflict` حين تكون الـ200 هناك. له اختبار.
3. تنبيه Metabase الذي أول لوحة له (بترتيب Metabase) في المهملات لا يذهب إلى لوحة ثانية تعرض البطاقة، وكذلك الاشتراك، وسببهما في التقرير "لوحته في المهملات". لولا ذلك يُكتب تنبيه ثانٍ على لوحة أخرى ويصيران اثنين بعد الاستعادة.
4. "الحيّ يسبق" يشمل المطابقة بالعنوان وحده أيضاً: سؤال حيّ وآخر بعنوانه في المهملات يطابق الحيّ، ولا يُكتب ثالث.

لا مكتبة ولا رمز خطأ ولا واجهة.

## لا قراءة تنسى
`grep -rnE '(dashboards|questions)_all' crates/*/src tools/*/src` بعد دمج `main`. أرقام الأسطر لكود الإنتاج:

| السطر | نوعه |
| --- | --- |
| `repos/dashboards.rs:90` و`:113` | كتابة |
| `repos/questions/content.rs:29` و`:56` | كتابة |
| `repos/questions/write.rs:100`، و`place.rs:43` | كتابة |
| `repos/trash.rs:80` و`:106` و`:137` و`:141` و`:155` و`:156` | كتابة |
| `repos/trash.rs:119` و`:122` و`:176` و`:180` و`:195` و`:214` | قراءة: مستودع المهملات (ومنه ما تقرؤه أداة النقل) |
| `repos/locks.rs:71` و`:79` | قراءة: قفل نقل المجلد |
| `repos/questions/write.rs:116` | قراءة: حد 5,000 |
| `repos/questions/mod.rs:92` | قراءة: عدد لوحات السؤال التي في المهملات |

وبقية السطور (11) اختبارات: `bi-server` (`alerts/live_tests/readings.rs`، و`nav_tests.rs`، و`builder_card_tests.rs`، و`values_query_tests.rs`، و`limit_tests.rs`، و`crud.rs`، و`trash/tests/list.rs` و`holds.rs`)، و`repos/query_logs/plan_tests.rs`. وأداة النقل لا تكتب `_all` في `src`: تقرأ عبر `repos/trash.rs`.

## الأداء
* `GET /dashboards/:id` وتشغيل البطاقة: لم يُضف استعلام. الشرط داخل view، والدوال التي يمران بها لم يتغير عدد جملها. هذا من قراءة الكود، لا من عدّ مقابل `main`.
* `find_by_hash` استعلام واحد كما كان. إنشاء بطاقة يزيد قراءة واحدة.
* قائمة المهملات استعلام واحد، واختبار `the_list_takes_no_query_for_each_entry` يعدّ جمل الطلب بعنصر وبسبعة.
* اختبارات خطط سجل الاستعلامات تمر، و`the_card_joins_search_their_tables_by_key` يثبت أن ربط السجل يبحث `dashboards_all` و`questions_all` بالمفتاح ولا يبني view.

## just mem
على macOS، بـMySQL مؤقتة على 33671 فيها `scripts/mem-seed.sql`، وبالطريقة نفسها للاثنين (`scripts/mem-check.sh` بحزمة الواجهة نفسها داخل البرنامج، وتشغيلان لكل واحد بالتناوب). المنفذ 8333 لأن 18080 كان مشغولاً بعملية `ssh` ليست من هذا العمل. كل الأوامر نجحت، والحد 50 MB.

| | بعد البدء | بعد الحمل | بعد 60 ثانية هدوء |
| --- | --- | --- | --- |
| `main` (`ab721685`) | 14.6 و14.1 MB | 41.6 و75.2 | **14.4 و15.0** |
| الفرع | 14.5 و14.6 MB | 35.9 و88.0 | **13.2 و15.7** |

لا فرق يُذكر. رقم "بعد الحمل" يتأرجح في الاثنين على macOS مع ضغط الذاكرة في الجهاز، فلا يُقرأ منه شيء.

## الترقية الحية
خادم `main` (2.2.0، `ab721685`) على 8331 بمخزن مؤقت كتب: لوحة ببطاقة وبطاقة سؤال محفوظ، وسؤالاً آخر، ورابطاً عاماً، وتنبيهاً، وتقريراً مجدولاً، ومفضلة. ثم خادم الفرع على المخزن نفسه، والبريد إلى mailpit:

* الترحيلات من `1..16,19` إلى `1..16,19,20`، وأعداد الصفوف كما هي، و`foreign_key_check` فارغ، ولا مفتاح أجنبي يشير إلى الاسمين القديمين.
* ردود الصفحات والتشغيل (12) متطابقة قبل الترقية وبعدها، إلا `GET /questions/:id` فزاد `trashed_dashboards: 0`.
* بعد نقل اللوحة: هي وتنبيهها وتقريرها `404`، والرابط العام وتشغيله `404 public_link_not_found`، والقوائم فارغة، وسؤالها `409 question_in_use`، ومجلدها `409 not_empty`.
* جعلت التنبيه والتقرير مستحقين وهي في المهملات وانتظرت 75 ثانية: لا بريد ولا حدث ولا تشغيل تقرير.
* بعد الاستعادة بـ75 ثانية: وصلت الرسالتان، والتنبيه `met`، والتقرير `sent`. وفروق الصفحات عما قبل النقل هي ما كتبه الفحص والإرسال وحدهما.
* سؤال محفوظ: نُقل (`404`)، واستُعيد، ونُقل، وحُذف نهائياً.
* آخرها `foreign_key_check` فارغ و`integrity_check` سليم، ولا سطر `WARN` ولا `ERROR` في سجل خادم الفرع.

## الفحوص
| الفحص | النتيجة |
| --- | --- |
| `just check` (fmt وclippy وcheck-rules والواجهة) | نجح بعد آخر دمج لـ`main` (`b693c6a9`): 1902 اختبار Rust و1978 اختبار واجهة، ولا فاشل ولا متجاهل |
| `just test-db` على 33673 إلى 33675 | نجح على الدمج نفسه: 2889 اختباراً (يتكرر بعضها لكل محرك)، ولا فاشل. باسم compose خاص (`trash-test-db`) حتى لا يمس حاويات مسار آخر |
| `just mem` | نجح، أعلاه |
| الترقية الحية | نجحت، أعلاه |
| `just mem-linux` | لم يُشغَّل |

## ما لم يُبنَ أو لم يُتحقق منه
* نص `errors.not_empty` لا يذكر المهملات بعد. العقد يطلبه، وهو في `trash-web`.
* سباق ضيق لم أحرسه: تقرير أو تنبيه أو رابط يُنشأ في اللحظة التي تُنقل فيها لوحته (بعد فحص المسار وقبل الكتابة) يُكتب ويرد `404`، ويبقى مخفياً حتى الاستعادة. العقد لا يطلب حراسة في `INSERT`.
* `widgets::update` و`tabs::*` لا تحرس اللوحة بنفسها: المسارات تقرأ اللوحة من الـview قبلها، والعقد يحرس `create_in` و`delete` وحدهما.
* بعد الترقية لا يعمل إصدار أقدم على المخزن نفسه، كأي ترحيل.
* النقل من Metabase حقيقي لم يُجرَّب: الاختبارات على ملفات تصدير اصطناعية.
* `just mem-linux` لم يُشغَّل.

## ما يلزم مسار الواجهة
* `GET /api/v1/admin/trash` يرد `{ "items": [ { "kind", "id", "folder_id", "title", "trashed_at", "delete_lock" } ], "truncated" }`. `kind`: `dashboard` أو `question`. `trashed_at` بصيغة `YYYY-MM-DD HH:MM:SS` وبـUTC. `delete_lock`: `null` أو `public_link` أو `alerts` أو `schedules`.
* `POST /api/v1/admin/trash/:kind/:id/restore` بلا جسم، و`DELETE /api/v1/admin/trash/:kind/:id`، وكلاهما `204`. الأخطاء: `403 forbidden`، و`404 not_found`، و`403 edit_locked`، و`422 invalid_input`.
* `DELETE` اللوحة والسؤال لم يتغير شكلهما (`204`).
* `GET /api/v1/questions/:id` فيه `trashed_dashboards` دائماً (عدد). لا يدخل في `hidden_dashboards`، و`dashboard_count` في القائمة يعدّه.
* بعد النقل والاستعادة والحذف النهائي يُعاد طلب ما يعرض العنصر. المفضلة وآخر ما فُتح يخفيهما الخادم ويعيدهما.

## أسئلة للمالك
لا شيء.
