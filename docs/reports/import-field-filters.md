# تقرير الإغلاق: import-field-filters

* **الفرع:** `track/import-field-filters`.
* **الـcommits:**
  * `64fa0e1` feat(metabase-import): read field filter widgets, dimensions and fields.json
  * `0a03d13` feat(metabase-import): rewrite field filters into optional conditions
  * `34a29ec` feat(metabase-import): carry field filter dashboard filters and report them
  * دمج `main` (ملفّا مسارين جديدين في `docs/tracks/` فقط، بلا تعارض)، وcommit هذا التقرير
* **الاختبار الفاشل أولاً:** في الشريحة 1 كتبت اختبارات `tags.rs` مع دالتين فارغتين، ففشلت 3. وفي الشريحة 2 كتبت اختبارات `field_filter.rs` و`rewrite` يعيد النص كما هو، ففشلت 9 ومعها اختبار `classify` القديم. في الشريحة 3 كتبت اختبارات `dashboard_filters.rs` و`report/field_filters.rs` واختبار التكامل مع الكود، ونجحت من أول تشغيل، فلم أرها تفشل.
* **commit الشريحتين 1 و2 وحده لا يمر بـclippy:** كل منهما يضيف حقلاً لا يُقرأ إلا في الشريحة التالية (`widget_type` ثم `field_filters`). الفرع كاملاً يمر.
* **حدود المسار:** كل ملف معدَّل في `tools/metabase-import/src/**` أو `tools/metabase-import/tests/**` أو `docs/deploy/metabase.md`، ومعه هذا التقرير. لم ألمس `crates/` ولا `scripts/` ولا `frontend/`. لا مكتبة جديدة، و`Cargo.toml` و`Cargo.lock` لم يتغيرا. لم أفتح `target/metabase-export` ولم أنسخه، ولم أتصل بأي Metabase.

## الصيغ (القرار 9)
الصيغ المقترحة الثلاث قبلها القالب والحارس كما هي، فلم أحتج بديلاً ولا تعديلاً في المحرك:
* `date/range`: `` (1 = 1 [[AND `t`.`c` >= {{tag_from}}]] [[AND `t`.`c` < {{tag_to}} + INTERVAL 1 DAY]]) ``
* `date/month-year`: `` (1 = 1 [[AND `t`.`c` >= DATE_FORMAT({{tag}}, '%Y-%m-01') AND `t`.`c` < DATE_FORMAT({{tag}}, '%Y-%m-01') + INTERVAL 1 MONTH]]) ``
* `string/=`: `` (1 = 1 [[AND `t`.`c` IN ({{tag}})]]) ``، وفلتره `multiple: true`.

الاختبارات تمرر كل صيغة على `template::render` ثم `guard::check` بقيم وبلا قيم. واختبار التكامل يفعل ذلك على نص البطاقة المحفوظ في SQLite بعد `--apply`، بفلاتر اللوحة المحفوظة كما يمررها الخادم.

## الملفات
* `tools/metabase-import/src/tags.rs` (جديد، 250 سطراً): `Tag` انتقل إليه من `export.rs`، ومعه `widget-type` و`dimension`. فيه قراءة `dimension` بالشكلين، و`attach` الذي يقرأ `fields.json` إن وُجد ويضع الجدول والعمود على كل Field Filter، في `cards.json` وفي نسخ البطاقات داخل اللوحات.
* `tools/metabase-import/src/export.rs`: `read` يستدعي `attach`. `read_optional` يقرأ ملفاً قد يغيب، ويستعمله `collections.json` أيضاً. `Mapping::variable` صار `Mapping::tag`، ويقبل هدف `variable` وهدف `dimension` بشكليهما. الملف 352 سطراً، وكان 345.
* `tools/metabase-import/src/sql_scan.rs` (جديد، 150 سطراً): يجد كل `{{name}}` ومكانه، وهل هو داخل `[[ ]]`، ويتخطى النصوص والأسماء بين علامات الاقتباس والتعليقات بقواعد `template.rs` نفسها.
* `tools/metabase-import/src/field_filter.rs` (جديد، 255 سطراً): `rewrite` تأخذ نص SQL والمتغيرات، وتعيد النص الجديد وكل المتغيرات بترتيب الاسم، أو سبب التخطي (`FieldFilterSkip`). وفيها اصطدام الاسم والاستبدال في النص.
* `tools/metabase-import/src/field_filter/condition.rs` (جديد، 270 سطراً): الصيغ الثلاث، والمتغيرات الناتجة، ورفض علامة `` ` `` في الاسم.
* `tools/metabase-import/src/classify.rs`: يستدعي `rewrite` قبل الفحص. `Skip::FieldFilter` صار يحمل السبب. `CardVariable` أخذ `multiple` و`tag` و`label_suffix`. `NativeCard.sql` صار `Cow`، ومعه `field_filters`. الفحص يعطي متغير القائمة قيمتين.
* `tools/metabase-import/src/dashboard_filters.rs` (جديد، 258 سطراً): `filters` انتقلت إليه من `convert.rs` مع اختباراتها الثلاثة. تغيّرت في أربعة أشياء: الربط بالـtag لا باسم المتغير، و`multiple` من المتغير، ولاحقة العنوان، وتسجيل التعارض بين قائمة وقيمة واحدة. ومعها ثلاثة اختبارات جديدة.
* `tools/metabase-import/src/convert.rs`: من 392 سطراً إلى 264 بعد نقل الفلاتر، ومساعدات اختباره أبسط.
* `tools/metabase-import/src/plan.rs`: عدّاد `widgets_with_field_filters`، والفلاتر من الملف الجديد. بقي 413 سطراً كما كان، لأن ضغط استدعاءين عوّض السطرين الجديدين.
* `tools/metabase-import/src/report.rs`: قسم «Field Filters» بعد الأرقام، والسبب من الملف الجديد.
* `tools/metabase-import/src/report/field_filters.rs` (جديد، 142 سطراً): القسم، ونص كل سبب، ونصيحة للمالك حين يستطيع أن يفعل شيئاً.
* `tools/metabase-import/src/main.rs`: أسماء الوحدات الجديدة.
* `tools/metabase-import/tests/fixtures/export/fields.json` (جديد): أربعة حقول بشكل رد Metabase، ومعها `fingerprint` و`has_field_values`. أحدها على جدول اسمه `order items`.
* `tools/metabase-import/tests/fixtures/export/cards.json`: البطاقات 10 إلى 13. فيها نطاق ونص بالشكل القديم، ونطاق بشكل MBQL 5 ومعه `{{created}}` في تعليق، وشهر على `order items`، وأداة `category` تُتخطى.
* `tools/metabase-import/tests/fixtures/export/dashboards/3.json` (جديد) و`dashboards.json`: لوحة «Orders»، وفيها فلتر نطاق مربوط بسؤالين، وفلتر نص، وفلتر شهر، وفلتر مربوط بالسؤال المتخطى.
* `tools/metabase-import/tests/import.rs`: الأعداد الجديدة في التجربة الجافة وسطور القسم الجديد. اللوحات يُبحث عنها بالعنوان. `fields.json` يمر بمرشّح jq، و`has_field_values` صار في قائمة ما يجب أن يُحذف. واختبار جديد: `--apply` يكتب الفلاتر الأربعة ونص SQL المحوَّل، وكل بطاقة يقبلها القالب والحارس بقيم وبلا قيم.
* `tools/metabase-import/tests/export_script.rs`: الحقول 32 إلى 34 في Metabase المصنوع، والسطر الأخير صار `saved 13 cards ... and 4 fields`.
* `docs/deploy/metabase.md`: فقرة «Field Filters عند النقل»، وأي جزء من تقرير النقل يصلح للمشاركة.

## الفحوص (البند د)
الأمر `just check` كاملاً نجح (exit 0) بعد دمج `main`:
* `scripts/check-rules.sh --self-test` و`scripts/check-rules.sh`: نجحا.
* `cargo fmt --all -- --check`: نجح.
* `cargo clippy --workspace --all-targets -- -D warnings`: نجح بلا تحذير.
* `cargo test --workspace`: نجح، 430 اختباراً بلا فشل ولا `#[ignore]`. منها في أداة النقل: 65 اختبار وحدة (كانت 37)، و4 للتصدير، و8 للنقل (كانت 7).
* `npm run typecheck` و`npm run lint` و`npm run test` (311 اختباراً) و`npm run build`: نجحت.
* `just mem`: لم يُشغَّل. المسار لا يمس مسار الاستعلام: أداة النقل تقرأ ملفات وتكتب في SQLite، والمحرك لم يتغير.

## لم يُجرَّب على التصدير الحقيقي
الاختبارات كلها على التصدير المصنوع. التصدير الذي عند المالك (بعد `filter-census`) فيه `fields.json` و`widget-type`، فلا يلزم تصدير جديد. التجربة الجافة، بلا `--apply` فلا يُكتب شيء، من جذر المشروع في `main`:

```sh
cargo run -p metabase-import -- \
  --export target/metabase-export --db /path/to/mijhar.db \
  --map 2=shop --map 3=crm --report target/metabase-import.md
```

ضع مسار `mijhar.db` الحقيقي، ورقم كل قاعدة Metabase مع slug مشروعها في مِجهَر.

**ما يُلصق للمدير:** القسم `## Field Filters` وحده، من سطر عنوانه إلى ما قبل `## اللوحات الجديدة`. فيه أعداد وأنواع أدوات إدخال فقط، ومثاله على التصدير المصنوع:

```
## Field Filters

* بطاقات جديدة حُوِّل فيها Field Filter: 3
* بطاقات لم تُنقل بسبب Field Filter: 2
  * تصدير قديم بلا widget-type: 1
  * أداة الإدخال category: 1
* تنبيه: أعمدة TIMESTAMP في Field Filters المحوَّلة تُقارن بمنطقة خادم القاعدة الزمنية، ...
```

**لا تُلصق باقي التقرير:** فيه أسماء الأسئلة واللوحات، و`## الأرقام` فيه أسماء المجلدات الجديدة. وإن ظهر في القسم سبب «يضيف المتغير ...» ففيه اسم متغير من SQL؛ احذفه قبل اللصق إن شئت.

المتوقع بالأعداد الحقيقية: 107 سؤالاً بـField Filter، كلها من الأنواع الثلاثة وأعمدتها معروفة. فإن لم يمنعها سبب آخر (`[[ ]]`، أو اسم مأخوذ، أو قاعدة بلا `--map`، أو رفض الحارس)، فالأسطر تحت «لم تُنقل بسبب Field Filter» قليلة أو صفر.

## الافتراضات والأسئلة المفتوحة
1. **الجدول باسمه الحقيقي (القرار 1).** سؤال يسمّي الجدول باسم مستعار (`FROM orders o WHERE {{created}}`) ينتقل، لكن MySQL يرفض فيه `` `orders`.`created_at` `` عند التشغيل بخطأ عمود غير معروف. القالب والحارس لا يكشفان ذلك عند النقل لأنهما لا يعرفان أعمدة القاعدة. أتوقعه نادراً، لأن السؤال نفسه لا يعمل في Metabase بالشكل نفسه، إلا إن كان في Metabase خيار اسم مستعار للمتغير لا يحفظه التصدير. لم أتحقق من وجود هذا الخيار.
2. **وسوم مختلفة الاسم تحت فلتر Metabase واحد.** إن ربط فلتر واحد سؤالين اسما وسميهما مختلفان (`created` و`date`)، تظهر في مِجهَر أربعة فلاتر تاريخ، اثنان منها «Created (من)». هذه قاعدة الاسم في القرار 10، وهي ما يحدث اليوم للمتغيرات العادية. الحل بعد النقل: توحيد الاسم في محرر مِجهَر، أو في Metabase قبل التصدير.
3. **عنوانا النطاق** «(من)» و«(إلى)» يُكتبان بالعربية في `filters_json` نفسه، كأي عنوان فلتر. لا يمران بـ`ar.json` لأنهما بيانات لا نص واجهة، فيبقيان بالعربية إن أُضيفت الإنجليزية لاحقاً.
4. **الشهر:** في Metabase يُختار شهر، وفي مِجهَر يُختار تاريخ ويُؤخذ شهره. أي يوم في الشهر يعطي النتيجة نفسها.
5. **قائمة وقيمة واحدة بالاسم نفسه في لوحة واحدة** (متغير `text` عادي و`string/=` محوَّل) تُسجَّل في سطر «متغيرات بالاسم نفسه وبنوع مختلف»، ويُؤخذ فلتر أول بطاقة. إن كان الأول قائمة، فاختيار قيمتين يكسر البطاقة الأخرى (`= ?, ?`).
6. **المحلل مكرر:** `sql_scan.rs` ينسخ قواعد محلل `template.rs` (النصوص والتعليقات) لأن دواله خاصة بالمحرك، و`crates/` خارج حدود المسار. اختلافهما يعني أن النقل يستبدل `{{tag}}` لا يستبدله القالب أو العكس. **اقتراح لمسار لاحق:** يكشف `bi-engine` دالة تعيد أماكن المتغيرات، فيحذف هذا المسار `sql_scan.rs`.
7. **العدّ في القسم الجديد** يعدّ البطاقة مرة لكل لوحة هي فيها، كسطر «بطاقات لم تُنقل» القديم.
8. **`export.rs` صار 352 سطراً** (كان 345). نقلت `Tag` منه إلى `tags.rs` حتى لا يزيد أكثر.

## القرص
بنيتُ في `target/` داخل الـworktree (`CARGO_TARGET_DIR="$PWD/target"`)، ويُحذف مباشرة بعد نجاح `--ff-only`. لم أنشئ حاويات Docker ولم أشغّل خادماً. `npm ci` في `frontend/` مرة واحدة قبل أول `just check`.
