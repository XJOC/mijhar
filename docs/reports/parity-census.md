# تقرير الإغلاق: parity-census

* **الفرع:** `track/parity-census`.
* **الـcommits:**
  * `b10f67c` feat(scripts/metabase-export): keep what Metabase parity needs
  * `041de13` feat(engine/metabase_risk): count builder questions and the builder scope
  * `35da26e` feat(engine/metabase_risk): count charts, dashboards and their filters
  * `dba8b0e` دمج `main` (وثائق مسارات التصميم فقط، بلا تعارض)
  * commit هذا التقرير
* **حدود المسار:** كل ملف معدَّل في القائمة المسموحة، ومعه هذا التقرير. لا مكتبة جديدة، و`Cargo.toml` و`Cargo.lock` لم يتغيرا. لم ألمس `tools/metabase-import/src/` ولا `crates/*/src/` ولا `frontend/`. لم أفتح `target/metabase-export` ولا أي شيء تحت `target/` في مجلد `main`، ولم أتصل بأي Metabase.
* **لم يُجرَّب على Metabase حقيقي.** كل الاختبارات على تصدير مصنوع يدوياً، وعلى مجلد `file://` يقوم مقام Metabase.

## الاختبار الفاشل أولاً
* **الشريحة 1:** كتبت اختبارَي التصدير الجديدين وعدّلت القديمين قبل لمس السكربت. فشلت 4 من 6:
  ```
  builder_questions_and_chart_settings_are_kept_and_what_they_name_is_saved_once: saved 4 cards, 0 dashboards, 2 collections and 0 fields
  tabs_dashboard_cards_and_filter_sources_are_kept_and_their_fields_saved: saved 0 cards, 1 dashboards, 2 collections and 0 fields
  a_session_export_saves_only_the_filtered_fields: saved 13 cards, 0 dashboards, 2 collections and 4 fields
  each_field_a_variable_names_is_requested_once_and_saved_with_allowed_keys: saved 2 cards, 0 dashboards, 2 collections and 2 fields
  test result: FAILED. 2 passed; 4 failed
  ```
  بعد السكربت نجحت الستة، ثم فشل اختبار النقل `the_filtered_export_drops_sensitive_fields_and_imports_the_same` لأن قيمته الحساسة `vip-customer-9431` كانت أيضاً القيمة الافتراضية لفلتر لوحة، والقرار 5 يُبقي هذه القيمة. غيّرتها في بيانات النقل المصنوعة إلى `paid` (التفصيل في الافتراضات).
* **الشريحة 2:** أضفت أسئلة الواجهة 15 إلى 26 إلى التصدير المصنوع، والنص المتوقع كاملاً، قبل الكود. فشل البناء:
  ```
  error: couldn't find file `crates/bi-engine/tests/../examples/metabase_risk/gui.rs`
  error: could not compile `bi-engine` (test "metabase_risk") due to 1 previous error
  ```
* **الشريحة 3:** أضفت اللوحة 3 و`viz-keys.json` وإعدادات الرسم، والنص المتوقع، قبل الكود. فشل البناء:
  ```
  error: couldn't find file `crates/bi-engine/tests/../examples/metabase_risk/boards.rs`
  error: could not compile `bi-engine` (test "metabase_risk") due to 1 previous error
  ```

## الأمران للمالك بعد الدمج
من جذر المشروع في `main`. الخطوات بالتفصيل في `docs/deploy/metabase.md`. أولاً انسخ قيمة `metabase.SESSION` من Chrome كما في القسم 1 هناك.

**التصدير:** الصق كل سطر وحده واضغط Enter، لا الثلاثة معاً، لأن `read` يأخذ ما يُلصق بعده. بعد السطر الأول الصق عنوان Metabase كما في المتصفح (مثل `https://metabase.example.com`) ثم Enter. بعد الثاني الصق قيمة الجلسة ثم Enter، ولن يظهر ما تلصقه.
```sh
read -r METABASE_URL && export METABASE_URL
read -rs METABASE_SESSION && export METABASE_SESSION
scripts/metabase-export.sh; unset METABASE_SESSION
```
آخر سطر يطبع: `saved N cards, N dashboards, N collections, N fields and N tables`. السطر الثالث يمسح قيمة الجلسة من الصدفة نجح التصدير أم فشل. بعده اخرج من Metabase في المتصفح.

**القياس:**
```sh
cargo run -p bi-engine --example metabase_risk -- target/metabase-export
```
الصق للمدير مخرجاته كاملة. فيها أعداد وأسماء Metabase نفسه فقط (العوامل وأنواع الرسم ومفاتيح الإعدادات)، بلا اسم جدول ولا عمود ولا سؤال ولا لوحة ولا قيمة ولا نص بطاقة.

تنبيه: السكربت يمسح التصدير السابق أول ما يبدأ (سلوك قديم). إن فشل في منتصفه (`401` مثلاً) فأعده بعد إصلاح السبب.

## الملفات
* `scripts/metabase-export.jq`: قائمة السماح حسب القرارات 1 إلى 7. سؤال الواجهة يُحفظ كاملاً (مرحلة `mbql.stage/mbql` أو `dataset_query.query`) بعد حذف ما يصف البيانات في أي عمق (`lib/stage-metadata` و`source-metadata` و`result_metadata` و`fingerprint` و`has_field_values`). أنواع جديدة: `card-files` (البطاقات و`viz-keys` من رد واحد)، و`tables`، و`table-ids`. و`field-ids` صار يقرأ `cards.json` وملفات اللوحات معاً ويجمع كل مرجع `field` برقمه، ومعه `source-field`.
* `scripts/metabase-export.sh`: رد `card` يمر في jq مرة واحدة ويُقسم إلى `cards.json` و`viz-keys.json`، فلا يصل الرد الخام إلى الصدفة ولا إلى القرص. دالة `fetch` تطلب كل رقم مرة واحدة للحقول والجداول، وفشل أي طلب يوقف التصدير. السطر الأخير يذكر الجداول.
* `docs/deploy/metabase.md`: ما يُحفظ الآن وما لا يُحفظ، وأن شروط أسئلة الواجهة ونصوص البطاقات والقيم الافتراضية للفلاتر صارت على القرص، وأقسام التقرير الجديدة.
* `tools/metabase-import/tests/export_script.rs`: اختباران جديدان على مجلد `file://`: (1) أسئلة الواجهة بالشكلين، والمبني على سؤال وعلى model، وإعدادات الرسم، و`viz-keys.json`، و`fields.json` و`tables.json` بكل رقم مرة واحدة. (2) لوحة بتبويبات وبطاقة نص ورابط وسلوك نقر وسلسلة وفلترين، والحقول التي يذكرها فلتر اللوحة. الاختباران القديمان تبعا السطر الأخير الجديد و`table_id`.
* `tools/metabase-import/tests/fixtures/parity/` (جديد): `card.json` و`dashboard.json` كما يرسلهما Metabase، و`dashboard.kept.json` ما يجب أن يبقى من اللوحة.
* `tools/metabase-import/tests/fixtures/export/dashboards/1.json` و`3.json`: القيمة الافتراضية لفلتر اللوحة صارت `paid`.
* `tools/metabase-import/tests/import.rs`: تعليق قائمة `SENSITIVE` فقط، ليقول إن قيمة الفلتر الافتراضية تُحفظ الآن.
* `crates/bi-engine/examples/metabase_risk/main.rs`: الوحدات الجديدة، و`print!` لأن التقرير ينتهي بسطر جديد.
* `crates/bi-engine/examples/metabase_risk/analysis.rs`: البطاقة تُقرأ مع `display` و`type` و`dataset`، و`dataset_query` يُقرأ JSON ثم يُفسَّر، ويُمرَّر سؤال الواجهة إلى `gui.rs`. 290 سطراً.
* `crates/bi-engine/examples/metabase_risk/dashboards.rs` (جديد، 88 سطراً): قراءة اللوحات وعدّ فلاترها، نُقلت من `analysis.rs` كما هي، ومعها تسليم كل ملف إلى `boards.rs` وجمع أرقام البطاقات في اللوحات.
* `crates/bi-engine/examples/metabase_risk/census.rs`: `Field.id` و`MISSING` صارا `pub(crate)`.
* `crates/bi-engine/examples/metabase_risk/parity.rs` (جديد، 82 سطراً): يجمع الأقسام الجديدة، ومعه `metabase_name` الذي يطبع `(other)` لكل اسم لا يشبه أسماء Metabase.
* `crates/bi-engine/examples/metabase_risk/mbql.rs` (جديد، 231 سطراً): قراءة مراحل سؤال الواجهة بالشكلين، والمصدر، والربط، والشروط، والعوامل، ومراجع الحقول، والتقسيم.
* `crates/bi-engine/examples/metabase_risk/gui.rs` (جديد، 315 سطراً): أعداد أسئلة الواجهة.
* `crates/bi-engine/examples/metabase_risk/scope.rs` (جديد، 133 سطراً): نطاق المنشئ بأول سبب.
* `crates/bi-engine/examples/metabase_risk/charts.rs` (جديد، 90 سطراً): الأسئلة لكل نوع رسم، ومحتوى `viz-keys.json` (يُقرأ بـ`deny_unknown_fields`).
* `crates/bi-engine/examples/metabase_risk/boards.rs` (جديد، 173 سطراً): التبويبات، والبطاقات بلا سؤال، وسمات بطاقات النص، والنقر، والسلاسل، والفلاتر.
* `crates/bi-engine/examples/metabase_risk/markdown.rs` (جديد، 142 سطراً): يفحص نص بطاقة النص سطراً سطراً ويرد ثماني قيم صح أو خطأ، ومعه اختبارا وحدة.
* `crates/bi-engine/tests/metabase_risk.rs`: الأعداد الجديدة، وثلاثة اختبارات: أقسام أسئلة الواجهة ونطاق المنشئ، وأقسام الرسوم واللوحات (وأن نص بطاقة النص وأسماء التبويبات والفلاتر وقيمها لا تظهر)، وتصدير قديم بلا `tables.json` و`viz-keys.json`. الترشيح في الاختبار صار يقسم `cards.json` كما يفعل السكربت.
* `crates/bi-engine/tests/fixtures/metabase-export/`: `cards.json` فيه أسئلة الواجهة 15 إلى 26 وإعدادات رسم لأربعة منها، و`fields.json` فيه الحقلان 9 و10 (والحقل 8 غائب عمداً)، و`tables.json` جديد (الجدول 3 غائب عمداً)، و`viz-keys.json` جديد مكتوب باليد ويجب أن يطابق ما يحسبه المرشّح، و`dashboards/3.json` جديد، والسؤالان 15 و17 أُضيفا إلى اللوحة 1.
* `docs/reports/parity-census.md`: هذا التقرير.

## ما يطبعه التقرير على التصدير المصنوع (الأقسام الجديدة)
```text
gui questions: 14
  in a dashboard: 3
  by stage count:
    1: 13
    2: 1
    3 or more: 0
  by source:
    table: 12
    question: 1
    model: 1
    card not in cards.json: 0
    other: 0
  with a join: 1
    with more than one join: 1
    joins by strategy:
      inner-join: 1
      left-join: 1
  with an implicit join (source-field): 1
  operators in filters (uses):
    =: 2
    >: 2
    and: 2
    segment: 1
    time-interval: 1
  operators in aggregations (uses):
    avg: 1
    count: 6
    distinct: 1
    metric: 1
    sum: 2
  operators in expressions (uses):
    +: 1
  breakouts:
    by temporal unit:
      month: 2
      quarter: 1
    binned: 1
    plain: 3
  with order-by: 1
  with a row limit: 1
  with chosen columns (fields): 2
  with a segment: 1
  with a metric: 1
  fields not in fields.json: 1 of 6
  tables not in tables.json: 1 of 3
builder scope (plan 2.15): 5 of 14 in scope
  out of scope by first reason:
    built on a question or model: 2
    more than one stage: 1
    aggregation outside count, sum, avg, min, max: 1
      distinct: 1
    binning: 1
    segment or metric: 2
    temporal unit outside day, week, month, year: 1
      quarter: 1
    unknown clause: 1
      page: 1
charts by display (in dashboards, all):
  (missing): 4, 14
  bar: 1, 3
  line: 1, 2
  scalar: 1, 4
  table: 0, 3
chart setting keys by display (viz-keys.json):
  (missing): 14 cards
  bar: 3 cards
    graph.dimensions: 1
    graph.metrics: 1
    stackable.stack_type: 1
  line: 2 cards
    column_settings: 1
    graph.dimensions: 2
    graph.goal_value: 1
    graph.metrics: 2
    graph.show_goal: 1
    graph.x_axis.title_text: 1
    series_settings: 1
    column_settings options:
      currency: 1
      number_style: 1
    series_settings options:
      axis: 1
      color: 1
      display: 1
  scalar: 4 cards
    column_settings: 1
    scalar.comparisons: 1
    column_settings options:
      suffix: 1
  table: 3 cards
dashboards with tabs: 1 of 3
  tabs: 2
virtual cards by display:
  heading: 1
  link: 1
  text: 2
text cards: 2
  markdown heading: 1
  bold or italic: 1
  link: 1
  list: 1
  image: 1
  table: 1
  code: 1
  html tag: 1
  none of these: 1
click behaviors: 3
  on one column: 1
  by type:
    crossfilter: 1
    link: 2
  by linkType:
    dashboard: 1
    url: 1
dashcards with series: 1
dashboard filters: 6
  by type:
    (missing): 3
    date/all-options: 1
    string/=: 2
  by values_source_type:
    (missing): 4
    card: 1
    static-list: 1
  with a default: 1
  by isMultiSelect:
    (missing): 4
    false: 1
    true: 1
  linked to another filter (filteringParameters): 1
```
في التصدير المصنوع الأسئلة 1 إلى 14 بلا `display`، وفلاتر اللوحتين 1 و2 بلا `type`، لذلك `(missing)`. تصدير بلا `tables.json` يطبع `gui questions and builder scope: tables.json missing, run scripts/metabase-export.sh again`، وبلا `viz-keys.json` يطبع سطرين مثله لمفاتيح الرسم وللوحات، ويبقى عدد الأسئلة لكل نوع رسم.

**تجربة من طرف إلى طرف خارج الاختبارات:** شغّلت السكربت الحقيقي (bash 3.2 المرفق مع macOS) على Metabase مصنوع من التصدير المصنوع نفسه، ثم أداة القياس على ما حفظه. طابق التقرير تقرير التصدير المصنوع إلا سطرَي الحقول والجداول الغائبة، لأني قدّمت الحقل 8 والجدول 3 هناك عمداً. حُذف المجلد المؤقت بعدها.

## الفحوص (البند د)
شغّلت `just check` كاملاً بعد `git merge main`، وفي `target/` الخاص بالمسار. النتيجة: exit 0.

| الفحص | النتيجة |
|---|---|
| `scripts/check-rules.sh --self-test` و`scripts/check-rules.sh` | نجحا |
| `cargo fmt --all -- --check` | نجح |
| `cargo clippy --workspace --all-targets -- -D warnings` | نجح، بلا تحذير |
| `cargo test --workspace` | نجح: 491 اختباراً بلا فشل. منها اختبارات التصدير 6 من 6، والنقل 9 من 9، والتقرير 9 من 9 (ومعها اختبارا `markdown.rs`) |
| `npm run typecheck` و`npm run lint` و`npm run test` (336 اختباراً) و`npm run build` | نجحت |
| `just mem` | **لم يُشغَّل**: المسار لا يمس مسار الاستعلام. التقرير مثال (`example`) يقرأ ملفات، والمحرك والخادم لم يتغيرا |

بعد commit هذا التقرير (وثيقة فقط) أعدت `just check` كاملاً قبل `--ff-only`.

## الافتراضات (قرارات اتخذتها خارج نص القرارات أو في تفسيرها)
1. **`type` و`dataset` في البطاقة يُحفظان.** القسم "المصدر: جدول أو سؤال أو model" لا يُحسب بدونهما. لا يصفان بيانات.
2. **الحقول المذكورة في اللوحات تُطلب أيضاً**، لا مراحل الواجهة وحدها: عمود يُربط به فلتر لوحة على سؤال واجهة، وعمود يأخذ منه فلتر قيمه (`values_source_config.value_field`)، وعمود في ربط النقر. بدونها لا يكفي تصدير واحد لترجمة فلاتر اللوحات على أسئلة الواجهة ولا لقيم الفلتر من سؤال، وهذا هدف المسار.
3. **`parameter_mappings[].card_id` يُحفظ.** القرار 3 أبقى `series`، وربط فلتر بسؤال في السلسلة يُعرف بهذا الرقم وحده.
4. **سلوك النقر على عمود واحد يُحفظ:** من `column_settings` في إعدادات بطاقة اللوحة لا يُحفظ إلا `click_behavior` لكل عمود، بالمفاتيح الأربعة نفسها. Metabase يضع النقر على عمود الجدول هناك، فبدونه ينقص عدّ النقر.
5. **`viz-keys.json` يعدّ أسماء خيارات `series_settings` أيضاً** كما يعدّ خيارات `column_settings`، لأن مفاتيحها أسماء سلاسل كذلك.
6. **نطاق المنشئ:** أضفت سبباً سابعاً هو "وحدة زمنية غير اليوم والأسبوع والشهر والسنة" قبل "بند لا تعرفه الأداة"، لأن الخطة تحدد هذه الوحدات الأربع. الوحدة `default` تُعدّ تقسيماً بسيطاً. `metric` في التلخيص يُعدّ تحت `segment` أو `metric` لا تحت التلخيص. ربط على سؤال يُعدّ "مبني على سؤال أو model"، وربط له أكثر من مرحلة يُعدّ "أكثر من مرحلة". مرحلة أولى بلا جدول ولا سؤال تُعدّ "بند لا تعرفه الأداة".
7. **عدّ العوامل:** في قسم أسئلة الواجهة عدد مرات الاستعمال (`uses`)، وفي نطاق المنشئ عدد الأسئلة. مراجع الأعمدة والتعابير والقيم (`field` و`expression` و`aggregation` و`value`) لا تُعدّ عوامل، ولا الغلاف `aggregation-options`.
8. **حماية من تسرب قيمة:** كل اسم يُطبع يمر بـ`metabase_name`: حروف إنجليزية صغيرة وأرقام و`-_./=!<>+*` وحتى 40 حرفاً، وإلا طُبع `(other)`. قيمة عربية لا تمر أبداً.
9. **"في لوحة"** يعني `card_id` لبطاقة في اللوحة. أسئلة السلسلة لا تُعدّ.
10. **سمات Markdown** تُكتشف بقواعد بسيطة سطراً سطراً (`markdown.rs`)، وتُفحص بطاقات `text` وحدها، لا `heading`. الشرطة السفلية داخل كلمة (`created_at`) لا تُعدّ مائلاً.
11. **التصدير القديم:** غياب `tables.json` يعني غياب قسمَي الواجهة، وغياب `viz-keys.json` يعني غياب مفاتيح الرسم واللوحات، لأن السكربت الجديد يكتب الملفين دائماً ولو فارغين.
12. **`lib/type` في أعلى `dataset_query`** ما زال يُحذف كما كان. لا أداة تقرؤه.
13. **مفاتيح `-idents`** في الشكل القديم (من Metabase 53) تُعدّ من حفظ Metabase الداخلي لا بنداً مجهولاً.
14. **اختبار اللوحات عبر السكربت** يضع `curl` صغيراً قبل الحقيقي يقرأ قائمة اللوحات من `api/dashboard-list`، لأن `api/dashboard` لا يكون ملفاً ومجلداً معاً على القرص. الطلب نفسه يمر بـ`curl` الحقيقي.
15. **القيمة الحساسة في بيانات النقل:** القيمة الافتراضية لفلتر اللوحة صارت تُحفظ بالقرار 5، فغيّرتها من `vip-customer-9431` إلى `paid` في لوحتين. `vip-customer-9431` باقية في القيم الافتراضية للمتغيرات، وما زالت تُحذف، فالاختبار يبقى صحيحاً.
16. ملفا الاختبار `export_script.rs` (481 سطراً) و`metabase_risk.rs` (487 سطراً) فوق 350، كما `import.rs` قبلهما. `check-rules` يستثني الاختبارات، وإنشاء ملف اختبار جديد خارج حدود المسار.

## أسئلة مفتوحة
1. **العمود الذي يشير إليه المفتاح الأجنبي** (`fk_target_field_id`) يُحفظ رقمه ولا يُطلب هو. المترجم يحتاج اسمه ليكتب شرط الربط الضمني، وهو غالباً `id` في جدول الحقل المطلوب. هل يُطلب في مسار المترجم؟
2. **فشل جدول أو حقل يوقف التصدير** (`404` أو `403` على `table/<id>` أو `field/<id>`). اخترت ذلك كما في `fields.json` من قبل، حتى لا يخرج عدد ناقص بصمت. إن حدث مع جدول محذوف أو بلا صلاحية فالحل مسار صغير يتخطاه ويعدّه.
3. **السبب السابع في نطاق المنشئ** (الوحدة الزمنية): هل يبقى، أم تُعدّ هذه الأسئلة داخل النطاق؟
4. **القاعدة التي تميز سؤال الواجهة** مكتوبة في `analysis.rs` و`tools/metabase-import/src/classify.rs` معاً، كما ذكر تقرير `risk-mbql5`.

## القرص
بنيتُ في `target/` داخل الـworktree (`CARGO_TARGET_DIR="$PWD/target"`)، و`npm ci` في `frontend/` مرة واحدة. يُحذف `target/` مباشرة بعد نجاح `--ff-only`. لم أشغّل خادماً، ولم أستعمل المنفذ 8080، ولم أنشئ حاويات Docker، ولم أبنِ `--release`.
