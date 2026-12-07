# تقرير الإغلاق: risk-mbql5

* **الفرع:** `track/risk-mbql5`.
* **الـcommits:**
  * `c966d4f` feat(engine/metabase-risk): read MBQL 5 stages like the import does
  * commit هذا التقرير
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

## لم يُجرَّب على التصدير الحقيقي
بأمر ملف المسار، لم أفتح `target/metabase-export`. لتشغيله في مجلد `main` بعد الدمج:
```bash
cargo run -p bi-engine --example metabase_risk -- target/metabase-export
```

**ما أتوقعه، للمقارنة لا للاعتماد:** في التصدير 298 سؤالاً و309 مراحل، فالأسئلة ذات المراحل المتعددة 11 على الأكثر، وهذا حد أعلى لسطر `sql with later stages`. وإن كانت كل مرحلة native هي الأولى في سؤالها (هكذا أفهم MBQL، ولم أتحقق منه على التصدير)، فمجموع `sql questions` و`sql with later stages` قريب من 176، و`gui questions` قريب من 122، و`unrecognized` صفر أو قريب منه. رقم بعيد عن هذا يعني شكلاً لم يغطه الاختبار.

## الافتراضات
1. **سؤال SQL بمراحل لاحقة لا يدخل في `sql questions`، ولا يُقاس نصه، ولا يُعدّ في `field filter questions`.** ملف المسار طلب "سطراً مستقلاً" ولم يحدد هل يدخل في القياس. اخترت الفصل لأن أداة النقل تتخطاه (`Skip::GuiQuestion`)، فإدخاله في المقام يجعل نسبة الرفض تحسب أسئلة لن تُنقل أصلاً. مجموع الأسطر الأربعة تحت `cards` يساوي عدد الأسئلة.
2. **مرحلة native أولى تتبعها مراحل تُعدّ في `sql with later stages` حتى إن غاب نصها**، كما تفعل أداة النقل (تفحص النوع وعدد المراحل فقط في هذه الحالة).
3. **`stages` تُقرأ قبل `type`**: سؤال فيه الاثنان يُحكم عليه بـ`stages`، كأداة النقل.

## أسئلة مفتوحة
1. **القاعدة مكتوبة في مكانين:** `analysis.rs` هنا و`classify.rs` في أداة النقل. لا يمكن مشاركتها دون وضعها في `crates/bi-engine/src/`، وهو خارج حدود المسار. إن تغيّرت في أحدهما فالآخر لا يتبعه، وكل منهما محمي باختبارات تصديره المصنوع وحده. هل ننقلها إلى مكان واحد في مسار لاحق؟
2. **هل نقيس نص SQL في الأسئلة ذات المراحل اللاحقة؟** إن أراد المدير معرفة هل يُقبل جزء SQL منها (لنقله وحده ثم إعادة بناء الباقي يدوياً)، فالتغيير سطر في `count_card` وسطر في التقرير.

## القرص
البناء في `target/` الخاص بالمسار، ويُحذف بعد الدمج مباشرة. لا حاويات Docker ولا خادم شُغّل. الـworktree يحذفه المدير بعد المراجعة.
