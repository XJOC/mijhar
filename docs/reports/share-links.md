# تقرير إغلاق: share-links

الرابط العام للوحة (الخطة 2.24، القسم 7 البند 13، مطابقة Metabase البند 7). المدير ينشئ رابطاً بفلاتر ثابتة ويلغيه، والزائر بلا حساب يفتح الصفحة وبطاقاتها. وأداة النقل تعدّ لوحات Metabase التي كان لها رابط ولا تنشئ رابطاً ولا تحفظ الـUUID.

## الخلاصة

* **الاختبارات الأحد عشر في العقد تمر كلها**، في `crates/bi-server/tests/public_links.rs`. كل اختبار يشغّل الملف التنفيذي `mijhar` الحقيقي على منفذ حقيقي ويرسل طلباته بمقبس TCP، فالترويسات والكوكي والسجل وقاعدة SQLite هي ما يراه زائر ومدير. مع `live-db` تُشغَّل البطاقات على قاعدة حقيقية أيضاً (MySQL 8.4 وMariaDB 11.4 نجحا كلاهما).
* **السجل لا يحمل الرمز.** اختبار في العملية نفسها بمشترك `tracing` بمستوى `trace` التقط أول مرة سطر "cross-origin request rejected" بالمسار كاملاً مع الرمز، لأن الفحص يعمل داخل موجّه `/api/v1` الذي يقصّ بادئته. أُصلح بإعادة تركيب المسار من `NestedPath` قبل الحكم عليه، ويكتب السطر `public` بدلاً منه.
* **الترويسات الثلاث** تُضاف من طبقة واحدة حول الموجّه كله (`routes/public/headers.rs`)، فتشمل رد الصفحة وأخطاء الفحص (`Origin` والمسار المجهول والطريقة الخاطئة) و`/p/*` من `index.html`، من غير تكرار في `assets.rs`.
* **كاش بعد الانتظار:** زائر انتظر دوره في الـ`Semaphore` يعيد قراءة الكاش بعد أخذه، فمن سبقه قد ملأه. بدونها 30 زائراً متزامناً على رابط واحد يشغّلون الاستعلام نفسه 30 مرة بالتتابع. الفحص أضافته بعد أن رأيت ذلك في تصميم مسار التشغيل، وهو في `routes/public/run.rs` مع اختبار.

## ما تغيّر ملفاً ملفاً

المستودع `crates/bi-store/`:
* `src/repos/public_links.rs` (جديد): الإنشاء بحدّي 20 و200 في جملة `INSERT ... SELECT ... WHERE` واحدة (فطلبان متزامنان لا يتجاوزانهما)، والقائمة بأسماء اللوحة والمجلد والمشروع والمنشئ، والحذف، والبحث بالـhash، وكتابة `last_opened_at` بشرط العشر دقائق في جملة `UPDATE` نفسها. `Debug` لنوع الرابط يخفي الـhash.
* `src/repos/mod.rs`: تسجيل الوحدة.
* `src/json_fields.rs`: `PublicFilters`، النوع الوحيد لـ`filters_json` (خريطة من اسم إلى قائمة نصوص، وما عداها يفشل عند القراءة).
* `tests/public_links.rs` (جديد): 11 اختباراً (الحدان، والتزامن بـ40 مهمة، والقائمة، والإلغاء والحذف المتتالي، والـ10 دقائق، و`Debug`، وفلاتر لا تطابق النوع).

الخادم `crates/bi-server/src/`:
* `routes/public/mod.rs` (جديد): الموجّه العام (لا `CurrentUser` فيه ولا فحص صلاحيات)، وفحص شكل الرمز (64 حرفاً من `[0-9a-f]`) قبل أي قراءة، و`open_link` الذي يقرأ الرابط من SQLite بالـhash في كل طلب ويحسب عدّاد الدقيقة.
* `routes/public/page.rs` (جديد): `GET /public/:token`، ونوع `PublicDashboard` الخاص يُبنى حقلاً حقلاً (لا نوع اللوحة مع حذف). فلتر الرابط يظهر بتسميته وقيمه، لا باسمه.
* `routes/public/run.rs` (جديد): `POST /public/:token/widgets/:id/run` بلا جسم، بفلاتر الرابط المحفوظة، بسجل `public` بلا مستخدم، وبانتظار الدور 10 ثوانٍ ثم `503 server_busy`.
* `routes/public/headers.rs` (جديد): الترويسات الثلاث، وتعريف المسار العام (`/p/*` و`/api/v1/public/*`) في مكان واحد.
* `routes/public/tests.rs` (جديد): 10 اختبارات في العملية، منها اختبار `trace` للسجل واختبار الكاش بعد الإلغاء.
* `routes/admin/public_links.rs` و`public_links_tests.rs` (جديدان): `GET /admin/public-links` و`POST /admin/dashboards/:id/public-links` و`DELETE /admin/public-links/:id`. الرمز في رد الإنشاء وحده، ويُولَّد بدالة معرّف الجلسة نفسها ويُحفظ بـ`stored_id` نفسها. لوحة بلا بطاقة استعلام 422، وفلاتر خارج قواعد `run` 422، وحد الروابط 409.
* `routes/admin/mod.rs`: المسارات الثلاثة، وإضافتها إلى قائمة اختبار منع المشاهد.
* `routes/mod.rs`: تركيب `/public` وطبقة الترويسات حول الموجّه كله.
* `routes/widgets.rs`: `Target::open_public` (بطاقة من لوحة الرابط، ومشروع معطّل يرد `unavailable`)، و`execute_as` بمصدر ومستخدم اختياري. التشغيل نفسه (القالب والحارس والمنفّذ والكاش والسجل) لا نسخة منه.
* `query/rate.rs` (جديد): عدّاد 120 طلباً في الدقيقة لكل رابط، في الذاكرة، بحد 400 مدخلاً مكتوب. و`query/mod.rs` لتسجيله.
* `query/log.rs`: `RunContext.user_id` صار `Option`. و`routes/drill.rs` و`explorer/mod.rs` و`filter_values.rs` و`preview.rs`: سطر `Some(...)` فقط.
* `state.rs`: `link_rates`، و`public_turn` (`Slots` بخانة واحدة، من النوع الموجود).
* `error.rs`: `PublicLinkNotFound` و`PublicLinkLimit` و`RateLimited` (مع `Retry-After`).
* `auth/origin.rs`: سطر الرفض لا يكتب مساراً عاماً. `auth/session.rs` و`auth/mod.rs`: `new_session_id` و`stored_id` متاحتان للخادم كله.
* `assets.rs`: اختبار لصفحة `/p/:token` من `index.html` بالترويسات الثلاث وبقاء بقية ترويسات الصفحة.
* `tests/public_links.rs` (جديد): الاختبارات الأحد عشر ومعها اختبار السجل الحي (انظر الجدول).

الواجهة:
* `frontend/src/api/types.ts`: `PublicLink` و`CreatedPublicLink` و`NewPublicLink` و`PublicDashboard` وما يتبعها، لا غير.
* `frontend/src/i18n/ar.json` و`en.json`: `errors.public_link_not_found` و`errors.public_link_limit` و`errors.rate_limited`.

أداة النقل:
* `scripts/metabase-export.jq`: `has_public_link` و`enable_embedding` منطقيان في كل لوحة. الـUUID لا يُكتب.
* `tools/metabase-import/src/export.rs`: الحقلان (غيابهما يقرأ `false`)، وإعدادات بطاقة اللوحة اللازمة لقراءة `click_behavior` (على البطاقة وعلى عمود منها) وعنوانها.
* `tools/metabase-import/src/plan/share.rs` (جديد) و`plan.rs`: الحساب (لوحات بروابط بأسمائها، والتضمين، وبطاقات النقر من نوع "الذهاب" بأسمائها، وأسئلة SQL بلا مصدر صفوف).
* `tools/metabase-import/src/report/share.rs` (جديد) و`report.rs`: قسم "المشاركة والنقر" في التقرير، ويذكر مرة أن التضمين وصلاحيات التنزيل لا تُنقل.
* `tools/metabase-import/tests/export_script.rs`: اختبار أن الـUUID لا يُحفظ في أي ملف تصدير، وأن الحقلين يُكتبان دائماً.
* `tools/metabase-import/tests/share_report.rs` (جديد) وعيّنات `fixtures/share` و`fixtures/share-old` (تصدير قديم بلا الحقلين) وسطر في `fixtures/parity/dashboard*.json`. الأداة لا تنشئ رابطاً (اختبار بـ`--apply`).

السكربتات:
* `scripts/mem-load.sh` و`mem-check.sh`: فئتان جديدتان في حمل `just mem`، صفحة عامة (20) وتشغيل عام (30) على رابط واحد.

## الاختبارات الأحد عشر

كلها في `crates/bi-server/tests/public_links.rs` (العمود الأخير: نتيجتها في `just check` بلا قاعدة، ثم في `just test-db` على MySQL 8.4 وMariaDB 11.4).

| # | الاسم | ما يثبته | النتيجة |
| - | ----- | -------- | ------- |
| 1 | `the_page_and_the_runs_show_no_sql_no_project_and_no_filter_name` | لوحة فيها `MIJHAR_SQL_MARKER` في SQL بطاقتين ومصدر صفوف واستعلام قيم، وأسماء مشروعين ومجلد واسم فلتر: لا شيء منها في الصفحة ولا في الردين، ولا المفاتيح `sql_query` و`rows_sql` و`values_query` و`project_id` و`name` و`dashboard_id` و`folder_id` | نجح، ونجح مع القاعدة (الصف `[[1]]`) |
| 2 | `errors_are_a_code_and_nothing_else` (ومعه `a_timeout_and_a_failed_query_are_a_code_and_nothing_else` مع `live-db`) | خطأ قالب، ورفض الحارس، وغير مضبوط، ومهلة، وفشل استعلام: `{"code": ...}` وحده بلا النص المميّز | نجح، ونجح مع القاعدة |
| 3 | `an_unknown_a_malformed_and_a_cancelled_token_get_the_same_answer` | 8 رموز (ملغى، مجهول، قصير، 63، 65، حروف كبيرة، غير hex، مسار ملتوٍ) تعطي 404 والجسم والترويسات نفسها، للصفحة وللتشغيل | نجح، ونجح مع القاعدة |
| 4 | `cancelling_a_link_stops_a_card_even_with_its_result_in_the_cache` (ونظيره في العملية `a_cached_result_stops_with_the_link`) | بعد الإلغاء: 404 للتشغيل وللصفحة. النتيجة في الكاش حقيقية مع القاعدة؛ بدونها يغطي الكاش اختبار العملية بنتيجة مزروعة | نجح، ونجح مع القاعدة |
| 5 | `a_body_cannot_change_the_saved_filters` | ثلاثة أجسام (فلتر آخر، مفتاح زائد، نص ليس JSON) تعطي رد التشغيل بلا جسم نفسه، ومع القاعدة الصف `[["Riyadh"]]` | نجح، ونجح مع القاعدة |
| 6 | `a_card_of_another_dashboard_is_not_found_with_a_valid_token` | بطاقة لوحة أخرى، وبطاقة غير موجودة: 404 `public_link_not_found`. بطاقة نص: 422 `invalid_input` | نجح |
| 7 | `an_admin_session_cookie_changes_nothing_on_a_public_path` | كوكي مدير صحيح وكوكي مزوّر وبلا كوكي: الرد نفسه للصفحة وللتشغيل. والكوكي ذاته جلسة في `/auth/me` | نجح |
| 8 | `the_121st_request_of_a_link_in_a_minute_is_refused_and_another_link_works` | 120 طلباً ينجح، والـ121 يرد 429 `rate_limited` مع `Retry-After` بين 1 و61، والتشغيل يدخل في العدد نفسه، ورابط آخر يرد 200 | نجح |
| 9 | `every_public_answer_carries_the_three_headers` | 12 رداً (200 و404 و422 و403 مرفوض بـOrigin مرتين و405 ومسار مجهول و`/p/:token` و`/p/` بتوكن وبغيره) كلها بـ`no-referrer` و`noindex, nofollow` و`no-store`. `/api/v1/health` بلا ترويستها | نجح |
| 10 | `the_token_is_shown_once_and_the_database_keeps_only_its_hash` | الرمز في رد الإنشاء فقط، لا في القائمتين، والمخزّن SHA-256 له، والرمز غير موجود في بايتات `mijhar.db` ولا `mijhar.db-wal` | نجح |
| 11 | `a_public_run_is_logged_with_the_public_source_and_no_user` | صف واحد: المصدر `public`، و`user_id` فارغ، و`widget_id` البطاقة (الحالة `ok` مع القاعدة و`error` بدونها) | نجح، ونجح مع القاعدة |

وبالإضافة إليها:
* `the_server_log_never_holds_a_token` (في الملف نفسه): سجل الخادم الحقيقي بعد الإنشاء والفتح والتشغيل وطلب مرفوض بـOrigin وفتح `/p/` وإلغاء، لا يحمل الرمز ولا hash ولا `/public/` ولا `/p/`.
* `no_log_line_holds_a_token` (`routes/public/tests.rs`): المشترك `trace` للعملية، من `log_capture.rs` الموجود، يلتقط السجل كله أثناء الإنشاء والفتح والتشغيل وطلبين مرفوضين بـOrigin وفتح `/p/`، ثم يبحث عن الرمز وعن hash: لا يظهر. وفيه فحص إيجابي بأن سطر الرفض سُجّل `public`.

## الفحوص (القسم 4-د)

`CARGO_TARGET_DIR` في مجلد المسار نفسه (`target/` هنا) لكل فحص.

* `cargo fmt --all -- --check`: نجح (ضمن `just check`).
* `cargo clippy --workspace --all-targets -- -D warnings`: نجح (ضمن `just check`).
* `cargo test --workspace`: نجح (ضمن `just check`، وأُعيد كاملاً بعد `git merge main`: كل سطور `test result` بلا فشل).
* `npm run typecheck` و`lint` و`test` و`build`: نجحت (ضمن `just check`، بعد `npm ci` في هذا المجلد).
* `check-rules.sh` (ذاتي ثم فعلي، ويشمل أن لكل رمز خطأ سطر ترجمة): نجح ضمن `just check`.
* `just check` كاملاً بعد دمج `main` فيه: نجح (رمز الخروج 0).
* `just test-db` (`MYSQL_PORT=33521 MARIADB_PORT=33522 POSTGRES_PORT=33523 COMPOSE_PROJECT_NAME=mijhar-share-links`): نجح كاملاً على MySQL 8.4 وMariaDB 11.4 وPostgreSQL 17. ملف `tests/public_links.rs` فيه 13 اختباراً حياً نجحت كلها على كل من MySQL وMariaDB.
* `just mem` بـ`PORT=8181` وMySQL مؤقتة على 33523 (حاوية `mijhar-links-mem-mysql`): انظر القسم التالي. حذفت `target/release` والحاوية والصورة بعده. لم ألمس 8080.

## الذاكرة (`just mem 60`، على macOS)

القياس على macOS يبيّن الاتجاه فقط (القسم 7 البند 12)، **ولم يُقس على Linux**، فلا أدّعي بلوغ حد 50 MB الرسمي. الحمل: 216 طلباً متنوعاً دفعة واحدة، منها 50 طلباً عاماً (20 صفحة و30 تشغيلاً) على رابط واحد.

| اللحظة | RSS |
| ------ | --- |
| بعد الإقلاع (قبل) | 12.7 MB |
| بعد الحمل مباشرة | 66.5 MB |
| بعد 60 ثانية هدوء (بعد) | 12.8 MB |

كل الإجابات كما هو متوقع. الطلبات العامة الثلاثون على البطاقة نفسها لم تصل إلى المحرك مرة زائدة: وصل 110 تشغيلات كما قبل إضافتها (والكاش خدم الباقي)، وظلّت أرقام الكاش (20 من 20) كما هي. الذروة (`VmHWM`) غير متاحة على macOS.

## افتراضات وأسئلة مفتوحة

1. **مفتاح `name` في اختبار 1:** عقد الاختبار يمنع المفتاح `name`، وعقد الصفحة يحمل `name` في كل تبويب. اختبرت لوحة بلا تبويبات، فالمفتاح غائب. اسم التبويب يصل للزائر عمداً. أحتاج تأكيد أن هذا هو المقصود.
2. **عمود لا يُقرأ (`column_unreadable`):** لم أبنِ استعلاماً يولّده: أنواع قاعدة الاختبار المزروعة كلها مدعومة في المحرك، ولم أبحث عن قيمة شاذة تكسر القراءة. تغطيه رحلة الخطأ العامة (رمز وحده، `error.rs`) وخرائط الرموز، لا اختبار حي بعمود حقيقي. الأخطاء الأربعة الأخرى في البند 2 مثبتة، المهلة بقاعدة حية.
3. **فلتر بلا تسمية:** إن تُرك `label` فارغاً في الفلتر، تصل التسمية فارغة للزائر ولا يُستبدل اسم المتغير بها (اسمه لا يظهر أبداً). أمر لمسار الواجهة (`share-links-web`).
4. **النص الإنجليزي والعربي لـ`errors.server_busy`** يقول إن الخادم "مشغول بالتحقق من كلمات مرور". والزائر يراه حين ينتظر دوره 10 ثوانٍ. لم أغيّر الجملة (ملف الترجمة لسطور رموزي فقط)، والأولى صياغة تناسب الحالتين.
5. **رمز مجهول لا يُحدّ:** طلب برمز مجهول يكلّف قراءة فهرس واحدة ولا يحسب في عدّاد أي رابط، ولا حد لكل IP في العقد. لا أراه ثغرة (التخمين 256 بتّاً)، لكن فيضاناً منه لا يوقفه شيء في الخادم.
6. **انتظار 10 ثوانٍ:** اختُبر بالدالة نفسها بانتظار 50 ملّي ثانية (`take_turn`)، لا بانتظار 10 ثوانٍ كاملة.
7. **الاختبارات المعتمدة على صفوف:** بدون `live-db` (أي `just check` وحده) تثبت الاختبارات ما لا يحتاج صفوفاً: ردود خطأ، وسجل بحالة `error`، وبدل الكاش الحقيقي في الاختبار 4 كاش مزروع في اختبار العملية. حالة الصفوف في 1 و5 و4 تُثبَّت في `just test-db`، وقد مرّ.
8. **`docs/deploy/metabase.md`** يصف حقول التصدير ولم أحدّثه (خارج الملفات المسموحة). الحقلان الجديدان `has_public_link` و`enable_embedding` يحتاجان سطراً هناك.
9. **مفاتيح `click_behavior`:** قرأت `type` و`linkType` من عيّنة `fixtures/parity` ومن مفاتيح الفلتر، ولم أقرأ تصدير Metabase الحقيقي (ممنوع). "ذهاب" عندي = `type == "link"` أو `linkType` من dashboard وquestion وurl؛ `crossfilter` يُستثنى لأنه فلترة. يُؤكَّد على التصدير الحقيقي.
10. **ما دون الاختبارات:** الشاشات (مسار `share-links-web`) غير مبنية، فلا يوجد زر إنشاء الرابط. الواجهة تبني الرابط من `<origin>/p/<token>` عند بنائها.
