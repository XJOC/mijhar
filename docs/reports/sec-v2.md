# تقرير إغلاق: sec-v2

تقوية دفاعية قبل إصدار 2.0.0، من مراجعة التغييرات منذ `v2.0.0-beta.3`. خمس ثغرات، كلها في الخادم، ولكل واحدة اختبار كُتب قبل الإصلاح وفشل عليه. لا مكتبة جديدة، ولا رمز خطأ جديد (فلا ترجمة جديدة)، ولا تغيير في الواجهة.

## ما تغيّر

### 1. النقر المطفأ لا يفتح الصفوف
* `crates/bi-server/src/routes/drill.rs`: دالة واحدة `rows_source` تعطي مصدر الصفوف إلا إن كان نقر البطاقة `off`. مساراً `rows` و`rows.csv` يجيبان `404 not_found` حين لا مصدر، كما يجيبان لبطاقة بلا مصدر صفوف، بعد فحص الصلاحية (فالغريب يأخذ `403` أولاً).
* `crates/bi-server/src/routes/admin/widgets.rs`: علامة `rows` التي يقرؤها المتصفح تأتي من `rows_source` نفسها، فما يرفضه الخادم هو بالضبط ما لا يعرضه المتصفح.
* `crates/bi-server/src/routes/admin/widgets/build.rs`: حين يعدّل غير المدير بطاقة SQL كتبها المدير، أو بطاقة لها مصدر صفوف كتبه المدير، يبقى إعداد النقر المحفوظ وتُهمل قيمته المرسلة.

### 2. لوحة فيها SQL المدير لا تنتقل بيد الباني
* `crates/bi-server/src/rbac/locks.rs`: `move_locked` صارت تقفل أيضاً حين `admin_sql`، لغير المدير فقط. المدير ينقلها كما كان.

### 3. فلتر جديد يحمل اسم متغير في SQL المدير
* `crates/bi-engine/src/template.rs`: دالة عامة `names` تعطي كل اسم مكتوب بين `{{` و`}}` (مقصوص الأطراف كما يقصه المحرك)، و`names_defined_variable` صارت تستعملها، فقراءة الصيغة في مكان واحد.
* `crates/bi-server/src/rbac/locks.rs`: `filter_change_locked` تأخذ نصوص SQL اللوحة (`written`)، وترفض لغير المدير، ما دام `admin_sql`، فلتراً جديداً (اسمه ليس بين المحفوظة) يذكره أي نص منها متغيراً.
* `crates/bi-server/src/routes/build.rs`: `sql_on` تقرأ `sql_query` و`rows_sql` لبطاقات اللوحة حين `admin_sql` فقط، وإلا لا تقرأ شيئاً (والمدير لا يُقرأ له شيء لأن أقفاله فارغة).
* `crates/bi-server/src/routes/admin/dashboards.rs`: `update` تمرّر هذه النصوص إلى `filter_change_locked`.

### 4. التعابير المحسوبة تبقى على قاعدتها وجدولها
* `crates/bi-server/src/routes/build.rs`: `require_saved_expressions` تأخذ البطاقة المحفوظة وقاعدة السؤال المرسل؛ البطاقة تُعير تعابيرها فقط لسؤال على قاعدتها نفسها (`project_id`) وجدولها الأساسي نفسه (`table`). غير ذلك `sql_not_allowed` كبقية رفض التعابير.
* `crates/bi-server/src/routes/preview.rs`: المعاينة تمرّر البطاقة كاملة وقاعدة المعاينة.
* `crates/bi-server/src/routes/admin/widgets/build.rs`: الحفظ يمرّر البطاقة المحفوظة و`project_id` المرسل.

### 5. شعار SVG
* `crates/bi-server/src/routes/identity/logo.rs`: سياسة الاستجابة صارت `default-src 'none'; style-src 'unsafe-inline'; sandbox`.
* `crates/bi-server/src/identity/svg.rs`: يُرفض الملف أيضاً إن:
  * كتبت حركةٌ رابطاً: أي خاصية `attributeName` قيمتها `href` أو `xlink:href` (بعد فك مراجع XML والقص وتوحيد حالة الأحرف)، على أي عنصر لا `<animate>` و`<set>` وحدهما.
  * كان عنصر في نطاق أسماء غير SVG: بادئته غير معرّفة أو معرّفة في أي مكان بنطاق آخر، أو أي `xmlns` افتراضي غير نطاق SVG. خصائص النطاقات الأخرى (مثل `inkscape:label`) تبقى مقبولة.
  * كان في CSS `@import` أو `image-set(` أو `url(` لا يبدأ عنوانه بـ`#`، في أي مكان من الملف (`<style>` وخاصية `style` وخصائص العرض مثل `fill`)، بعد فك مراجع XML ثم هروب CSS، فلا يخفي أحدهما الكلمة.

### الاختبارات والوثائق
* `crates/bi-server/src/routes/drill_tests.rs`: `a_card_whose_click_is_off_opens_no_rows` (مشاهد بمنحة مجلد، وبانٍ بدور، والمدير، على المسارين؛ ثم يعود النقر فيصل الطلب إلى المحرك).
* `crates/bi-server/src/routes/build_tests/cards.rs`: `the_click_on_the_admins_sql_stays_as_the_admin_set_it`.
* `crates/bi-server/src/routes/build_tests/guards.rs`: `a_dashboard_with_the_admins_sql_an_alert_or_a_report_does_not_move` (كان اسمه `a_dashboard_with_an_alert_or_a_report_does_not_move` وكان يتوقع نجاح النقل مع بطاقة SQL أو مصدر صفوف؛ صار يتوقع القفل)، و`a_new_filter_the_admins_sql_names_is_the_admins_to_add`.
* `crates/bi-server/src/routes/build_tests/preview.rs`: `a_card_lends_its_expressions_only_on_its_database_and_table`.
* `crates/bi-server/src/routes/build_tests/sql.rs`: `a_kept_expression_keeps_its_database_and_table`.
* `crates/bi-server/src/routes/build_tests/mod.rs`: `World::browses_hr` يمنح دور الباني القاعدتين.
* `crates/bi-server/src/rbac/locks.rs` (اختبارات الوحدة): `the_admins_sql_keeps_the_dashboard_in_its_folder` و`a_new_filter_the_admins_sql_names_is_locked`.
* `crates/bi-engine/src/template.rs`: `names_are_every_variable_written_wherever_it_stands`.
* `crates/bi-server/src/identity/svg_tests.rs`: `links_animated_foreign_markup_and_outside_styles_are_refused` (22 حالة وجذر بنطاق XHTML) و`local_references_and_svg_under_a_prefix_pass`.
* `crates/bi-server/src/routes/identity/logo_tests.rs`: اختبار الترويسات `an_uploaded_logo_is_listed_and_served_to_anyone_under_a_strict_policy` يطلب `sandbox`.
* `docs/reports/sec-v2.md` وسطر في `docs/progress.md`.

## الاختبار قبل الإصلاح وبعده

commit الاختبارات وحده (`7566021`) على الكود القديم: `test result: FAILED. 1 passed; 8 failed`. الثمانية فشلت كما يُنتظر: `rows` أجاب 503 بدل 404، والباني أعاد النقر إلى `Auto`، والنقل والفلتر الجديد أجابا 200 بدل 403، والمعاينة 503 بدل 403، والحفظ 200 بدل 403، وفحص SVG لم يرفض، والترويسة بلا `sandbox`. الناجح الوحيد هو اختبار الملفات التي يجب أن تُقبل.

بعد الإصلاح: كلها تنجح، مع بقية الاختبارات.

## الفحوص

* `just check` في الـworktree (`CARGO_TARGET_DIR` خاص بالمسار): نجح كاملاً. `check-rules` OK (مع الاختبار الذاتي)، و`cargo fmt --check` وclippy بـ`-D warnings` نظيفان، و`cargo test --workspace` نجح (1609 اختباراً)، وفي الواجهة typecheck وlint و1891 اختباراً في 245 ملفاً والبناء.
* `git merge main` قبل الدمج: `main` لم يتقدّم منذ بدء المسار. `just check` أُعيد بعد كتابة هذا التقرير ونجح.
* لم يُشغَّل `just mem`: لا شيء هنا يمس مسار الاستعلام في المحرك (القراءة صف بصف والمخازن كما هي)؛ التغيير فحوص قبل التشغيل، وقراءة بطاقات لوحة واحدة من SQLite عند حفظ لوحة فيها SQL المدير.

## هل المشكلة في 1.0.x؟

لا. صفحة الصفوف والباني والأقفال والهوية كلها من v2: الملفات `routes/drill.rs` و`rbac/locks.rs` و`routes/build.rs` و`identity/svg.rs` غير موجودة في `v1.0.2` ولا `v1.0.3`.

## قرارات وافتراضات

* **المعاينة (البند 4):** نُفّذ الشرط على صورة "البطاقة تُعير تعابيرها لقاعدتها وجدولها فقط" لا "ارفض كل معاينة تذكر بطاقة على قاعدة أخرى". السبب: المحرر يرسل `widget_id` دائماً لبطاقة قائمة، والباني يستطيع تغيير قاعدة سؤاله فيه قبل الحفظ؛ الرفض المطلق كان سيكسر معاينة سؤال بلا تعابير بعد تغيير القاعدة. الأمان واحد في الحالتين، لأن `widget_id` لا يُستعمل في المعاينة إلا لإعارة التعابير. الرمز `sql_not_allowed` كبقية رفض التعابير، لا `forbidden`. والقاعدة نفسها (دالة واحدة) في المعاينة والحفظ، فالجدول يُفحص في المعاينة أيضاً.
* **النقر (البند 1):** يُرفض للجميع حين يكون مطفأً، المدير أيضاً، لأن المسار مسار النقر. وإبقاء الإعداد المحفوظ يشمل بطاقة السؤال التي لها مصدر صفوف كتبه المدير، لا بطاقة SQL وحدها: النقر هو ما يشغّل ذلك المصدر.
* **أسماء الفلاتر (البند 3):** تُقرأ نصوص كل بطاقات الاستعلام في اللوحة (`sql_query` و`rows_sql`)، و`{{name}}` يُعدّ حتى داخل النصوص والتعليقات. هذا أوسع من SQL المدير وحده، فلا يفوت اسم؛ وSQL الباني لا يحمل `{{` أصلاً (النص المولّد يرفض علامات القالب). الفلتر "جديد" إن لم يكن اسمه بين المحفوظة؛ تغيير المحفوظة مقفل أصلاً ما دام `admin_sql`.
* **SVG (البند 5):** `image-set(` أضيف لأنه يحمّل صورة بلا `url(`. و`url()` الفارغ يُرفض. والبحث في الملف كله لا داخل `<style>` وحده، فنص ظاهر فيه `url(` يُرفض أيضاً؛ ثمن مقبول لحارس ثالث.

## مفتوح للمدير

* **ملفات Inkscape بصيغتها الخاصة** فيها عناصر `<sodipodi:namedview>` و`<rdf:RDF>` في `<metadata>`، فصارت تُرفض. الحل للمستخدم تصدير "Plain SVG" أو "Optimized SVG". ونص الخطأ `errors.identity_logo_unsafe` يذكر "برمجة أو رابط إلى خارجه"، ولا يصف هذا السبب؛ تعديله قرار للواجهة.
* **قفل النقل لا يظهر في الواجهة:** سبب القفل الجديد لا يُرسل في `delete_lock` (فلا نوع جديد في العقد)، فقائمة "نقل إلى" تبقى مفتوحة للباني ويجيبه الخادم `edit_locked` عند الحفظ. إن أُريد أن تُعطَّل القائمة مسبقاً فذلك حقل في العقد وتعديل في الواجهة.
* **محرر النقر** يبقى قابلاً للتغيير عند الباني على بطاقة SQL المدير، والخادم يُبقي القيمة المحفوظة بصمت. إخفاء المجموعة أو قفلها في الواجهة قرار لاحق.
* **`PROJECT_PLAN.md` (السطر 1434)** يصف قاعدة SVG القديمة والسياسة بلا `sandbox`، و`docs/design/identity.md` (السطر 110) يذكر السياسة القديمة كذلك. لم أعدّلهما لأنهما خارج حدود المسار؛ يحتاجان سطراً من المدير.
