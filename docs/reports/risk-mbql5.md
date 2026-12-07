# تقرير الإغلاق: risk-mbql5

* **الفرع:** `track/risk-mbql5`.
* **الـcommits:**
  * `c966d4f` feat(engine/metabase-risk): read MBQL 5 stages like the import does
  * `adc91a5` docs(reports): risk-mbql5 closing report
  * commit النتيجة الحقيقية: أُضيفت بعد الدمج الأول، بطلب المالك، فدُمج المسار مرة ثانية
* **الاختبار الفاشل أولاً:** أضفت 6 أسئلة بشكل MBQL 5 إلى التصدير المصنوع وحدّثت الأرقام المتوقعة قبل الكود. فشل `reports_hand_made_export` بالعَرَض نفسه الذي ظهر في التصدير الحقيقي: الأسئلة الستة كلها في `unrecognized` (7 بدل 3)، و`sql` بقي 6 بدل 8. نجح بعد الكود.
* **حدود المسار:** كل ملف معدَّل في القائمة المسموحة، ومعه هذا التقرير. لا مكتبة جديدة، و`Cargo.toml` و`Cargo.lock` لم يتغيرا. لم ألمس `tools/metabase-import/` ولا `scripts/` ولا `crates/bi-engine/src/`. لم أفتح `target/metabase-export` ولم أنسخه.

## الملفات
* `crates/bi-engine/examples/metabase_risk/analysis.rs`: `DatasetQuery` يقرأ `stages[]` (`lib/type` و`native` و`template-tags`) إلى جانب الشكل القديم. دالة `shape` جديدة تحدد نوع السؤال بقاعدة `tools/metabase-import/src/classify.rs` نفسها (التفصيل تحت)، و`count_card` يعدّ حسب ناتجها. حقل جديد `sql_with_stages` في `Report`، وسطر جديد في المخرجات: `  sql with later stages: N`. الملف 262 سطراً.
* `crates/bi-engine/tests/fixtures/metabase-export/cards.json`: 6 أسئلة جديدة (9 إلى 14) بشكل MBQL 5، فيها مفاتيح يحذفها مرشّح التصدير (`lib/type` في أعلى `dataset_query`، و`id` و`default` و`dimension` في المتغير، و`source-table` و`aggregation` في مرحلة الواجهة) حتى يتأكد الاختبار الثاني أن المرشّح يُبقي ما تقرؤه الأداة. الأسئلة 1 إلى 8 بالشكل القديم لم تتغير.
* `crates/bi-engine/tests/metabase_risk.rs`: الأرقام المتوقعة للتصدير الجديد (14 سؤالاً)، وفحص نص السطر الجديد والنسب الجديدة.

## القاعدة (مطابقة لأداة النقل)
| شكل `dataset_query` | يُعدّ في |
|---|---|
| `stages` فيها مرحلة واحدة `mbql.stage/native` ولها `native` | `sql questions`، ويُقاس نصها ومتغيراتها من المرحلة |
| أول مرحلة `mbql.stage/native` وبعدها مراحل أخرى | `sql with later stages` |
| أول مرحلة `mbql.stage/mbql` | `gui questions` |
| مرحلة native واحدة بلا نص، أو `lib/type` آخر | `unrecognized` |
| `stages` فارغة أو غائبة | الشكل القديم كما كان: `type = native` أو `query` |

أسئلة التصدير المصنوع الجديدة، سؤال لكل حالة:
* 9: مرحلة native بمتغير تاريخ: مقبول. لو لم تُقرأ متغيرات المرحلة لرُفض بـ`template_undefined_variable`، فقبوله يثبت أنها تُقرأ.
* 10: مرحلة native بمتغير `dimension`: يُعدّ في `field filter questions`، ويُرفض بـ`template_undefined_variable` كنظيره القديم (السؤال 3).
* 11: مرحلة `mbql`: `gui questions`.
* 12: مرحلة native تتبعها مرحلة `mbql`: `sql with later stages`.
* 13 و14: `lib/type` غير معروف، ومرحلة native بلا نص: `unrecognized`.

التقرير على التصدير المصنوع (أعداد ونسب فقط، بلا اسم سؤال ولا نص SQL):
```text
cards: 14
  sql questions: 8
  sql with later stages: 1
  gui questions: 2
  unrecognized: 3
sql rejected: 5 of 8 (62.5%)
  sql_unsupported: 1 (12.5%)
  template_nested_block: 1 (12.5%)
  template_undefined_variable: 2 (25.0%)
  template_variable_in_string: 1 (12.5%)
field filter questions: 2
dashboards: 2
dashboard filters: 3 (2 mapped to cards)
```

## الفحوص (البند د)
`main` لم يتقدم منذ فتح الفرع (`e56d5c3`)، فـ`git merge main` لا يجلب شيئاً، والفحص أدناه على الفرع كما يُدمج. بُني في `target/` الخاص بالمسار (`CARGO_TARGET_DIR="$PWD/target"`)، و`npm ci` قبله مرة واحدة.

| الفحص | النتيجة |
|---|---|
| `scripts/check-rules.sh` والاختبار الذاتي | نجح |
| `cargo fmt --all -- --check` | نجح |
| `cargo clippy --workspace --all-targets -- -D warnings` | نجح |
| `cargo test --workspace` | نجح: 397 اختباراً بلا فشل، ومنها اختبارا `metabase_risk.rs` |
| `npm run typecheck` و`lint` و`test` و`build` | نجحت (311 اختباراً في الواجهة) |
| `just mem` | **لم يُشغَّل**: الأداة مثال (`example`) خارج مسار الاستعلام، كما ينص ملف المسار |

**قبل الدمج الثاني** (إضافة النتيجة الحقيقية إلى هذا التقرير، بلا تغيير في الكود): `just check` نجح كاملاً مرة ثانية: القواعد وfmt وclippy، و397 اختبار Rust بلا فشل، و311 اختبار واجهة، والبناء.

## النتيجة على التصدير الحقيقي
بأمر ملف المسار، لم أفتح `target/metabase-export`. شغّل المالك الأداة في مجلد `main` بعد الدمج الأول، ولصق الناتج (أعداد فقط):
```text
cards: 298
  sql questions: 176
  sql with later stages: 0
  gui questions: 122
  unrecognized: 0
sql rejected: 107 of 176 (60.8%)
  template_undefined_variable: 107 (60.8%)
field filter questions: 107
dashboards: 14
dashboard filters: 23 (19 mapped to cards)
```

**طابق التوقع المكتوب قبل التشغيل:** 298 سؤالاً و309 مراحل، فالأسئلة ذات المراحل المتعددة 11 على الأكثر. توقعت أن يقترب مجموع SQL من 176 والواجهة من 122 و`unrecognized` من الصفر، فجاءت الأرقام بالضبط: 176 و0 و122 و0. الأسئلة كلها مفهومة الآن، والمراحل الـ11 الزائدة كلها في أسئلة الواجهة.

| أسئلة Metabase | العدد | من 298 |
|---|---|---|
| SQL يقبله القالب والمحلل اليوم | 69 | 23% |
| SQL فيه Field Filter | 107 | 36% |
| مبني بالواجهة، بلا SQL | 122 | 41% |

**القراءة:**
1. `sqlparser` يقرأ أسئلة SQL الـ176 كلها: سطر `sql_unsupported` غائب، أي 0%، تحت حد 5% في البند 1 من أسئلة `engine-template.md` المفتوحة.
2. لا كتل متداخلة (`template_nested_block`) ولا متغير داخل نص (`template_variable_in_string`).
3. الرفض كله `template_undefined_variable` (107)، وأسئلة Field Filter عددها 107 أيضاً. الأداة تترك متغير Field Filter بلا قيمة عمداً، فيُرفض كل سؤال يستعمله، والعددان متساويان، فالمجموعتان واحدة على الأرجح. معناه أن لا snippets ولا إشارات إلى أسئلة أخرى (`{{#12}}`) خارج أسئلة Field Filter. الاستثناء الوحيد الممكن: متغير Field Filter معرّف في سؤال وغير مستعمل في نصه.
4. "يقبله القالب والمحلل" لا يعني "ينتقل": أداة النقل قد تتخطى بعض الأسئلة الـ69 لسبب آخر (قاعدة بلا `--map`، أو سؤال على غير لوحة، أو رفض الحارس). العدد الفعلي يعطيه `metabase-import` بلا `--apply`، لأنه لا يكتب شيئاً في هذا الوضع.

## الافتراضات
1. **سؤال SQL بمراحل لاحقة لا يدخل في `sql questions`، ولا يُقاس نصه، ولا يُعدّ في `field filter questions`.** ملف المسار طلب "سطراً مستقلاً" ولم يحدد هل يدخل في القياس. اخترت الفصل لأن أداة النقل تتخطاه (`Skip::GuiQuestion`)، فإدخاله في المقام يجعل نسبة الرفض تحسب أسئلة لن تُنقل أصلاً. مجموع الأسطر الأربعة تحت `cards` يساوي عدد الأسئلة.
2. **مرحلة native أولى تتبعها مراحل تُعدّ في `sql with later stages` حتى إن غاب نصها**، كما تفعل أداة النقل (تفحص النوع وعدد المراحل فقط في هذه الحالة).
3. **`stages` تُقرأ قبل `type`**: سؤال فيه الاثنان يُحكم عليه بـ`stages`، كأداة النقل.

## أسئلة مفتوحة
1. **القاعدة مكتوبة في مكانين:** `analysis.rs` هنا و`classify.rs` في أداة النقل. لا يمكن مشاركتها دون وضعها في `crates/bi-engine/src/`، وهو خارج حدود المسار. إن تغيّرت في أحدهما فالآخر لا يتبعه، وكل منهما محمي باختبارات تصديره المصنوع وحده. هل ننقلها إلى مكان واحد في مسار لاحق؟
2. **قرار للمدير: دعم Field Filters.** هو العائق الوحيد في أسئلة SQL، ودعمه يرفع المقبول من 69 إلى 176 على الأكثر. أسئلة الواجهة الـ122 لا يحلها أي دعم في القالب: نقلها يحتاج إعادة كتابتها بـSQL يدوياً أو أداة تترجم MBQL، وهذا قرار منفصل.
3. **أُغلق:** سؤال "هل نقيس نص SQL في الأسئلة ذات المراحل اللاحقة؟" لم يعد يلزم، لأن التصدير الحقيقي ليس فيه سؤال من هذا النوع.

## القرص
البناء في `target/` الخاص بالمسار، ويُحذف بعد كل دمج مباشرة (1.4 GB بعد الدمج الأول). لا حاويات Docker ولا خادم شُغّل. الـworktree يحذفه المدير بعد المراجعة.
