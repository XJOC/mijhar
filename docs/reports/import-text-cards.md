# تقرير الإغلاق: import-text-cards

* **الفرع:** `track/import-text-cards`.
* **الـcommits:**
  * `fc6dd6d` fix(metabase-import): read dashcards whose embedded card is empty or partial
  * `c65aae5` feat(metabase-import): count the text cards each dashboard leaves out
* **حدود المسار:** لم يُعدَّل ملف خارج `tools/metabase-import/src/**` و`tools/metabase-import/tests/**`، غير هذا التقرير. لا مكتبة جديدة، و`Cargo.lock` لم يتغير. لم يُفتح `target/metabase-export` ولم يُنسخ.
* **الاختبار الفاشل أولاً:** بعد تعديل الـfixture وكتابة الاختبار، فشلت 8 من 9 اختبارات تكامل بالخطأ نفسه الذي رآه المالك: `dashboards/1.json is not a Metabase export file ... missing field id`. ثم كُتب الكود.

## الملفات

* `tools/metabase-import/src/export.rs`: دالة `lenient` تقرأ كائناً اختيارياً لا يلزم النقل: إن لم يطابق شكله قُرئ `None` بدل أن يُفشل الملف كله. تُستعمل لـ`DashCard.card` ولـ`collection` في البطاقة واللوحة. و`Parameter.name` صار اختيارياً. واختباران جديدان.
* `tools/metabase-import/src/dashboard_filters.rs`: فلتر Metabase بلا اسم يأخذ عنوان المتغير في SQL، ويُذكر برقمه في قائمة الفلاتر التي لم تُنقل. واختبار جديد.
* `tools/metabase-import/src/plan.rs`: حقل `text_cards` في اللوحة المخطَّطة: عدد بطاقاتها بلا سؤال (`card_id: null`). واختبار الترتيب القديم صار ببطاقة نصية فيها `card: {}`، ويتحقق من العدد.
* `tools/metabase-import/src/report.rs`: سطر تحت كل لوحة جديدة فيها بطاقات بلا سؤال: «بطاقات بلا سؤال (نص أو عنوان أو رابط) لم تُنقل: N». بلا نص البطاقة. لا يظهر السطر إن كان العدد صفراً.
* `tools/metabase-import/tests/fixtures/export/dashboards/1.json`: البطاقة النصية صار فيها `"card": {"query_average_duration": null}`، وهو ما يرسله Metabase، ويصير `{}` بعد قائمة السماح. فيمر الشكل الخام والمفلتر كلاهما باختبارات التكامل.
* `tools/metabase-import/tests/import.rs`: اختبار جديد: لوحة مصنوعة فيها بطاقة `card: {}`، وبطاقة `card: null`، وبطاقة سؤال (`card_id: 2`) نسختها المضمّنة ناقصة (`{"name": ...}` بلا `id`). التحليل ينجح، واللوحة المكتوبة فيها بطاقة السؤال وحدها في الموضع 0، والتقرير يعدّ اثنتين. واختبار التجربة الجافة يتحقق من سطر لوحة Sales (بطاقة واحدة متروكة).
* `docs/reports/import-text-cards.md`: هذا التقرير.

## الحقول الإلزامية في `export.rs`: ما تغيّر ولماذا

| الحقل | القرار | السبب |
|---|---|---|
| `DashCard.card` | يُقرأ `None` إن كان `{}` أو ناقصاً أو `null` أو غائباً | هو سبب التوقف. السؤال يُؤخذ من `cards.json` أولاً كما في `plan.rs`، والنسخة المضمّنة احتياط فقط. إن غاب السؤال من `cards.json` أيضاً يُذكر في التقرير «اللوحة تشير إليها، وليست في ملف البطاقات» كما كان |
| `Card.collection` و`Dashboard.collection` | كائن بلا `name` يُقرأ `None` | لا يلزم النقل: اسم المجلد من `collections.json` أولاً، وإن لم يوجد يصير `Metabase <id>` |
| `Parameter.name` | اختياري | اختياري في مخطط Metabase نفسه (لوحة أُنشئت عبر الـAPI قد تخلو منه)، والنقل لا يحتاجه: عنوان الفلتر يُؤخذ من المتغير |

أُبقيت إلزامية لأن النقل لا يعمل بدونها، وMetabase يرسلها دائماً:

* `Card.id` و`Card.name` في `cards.json`: مفتاح الربط وعنوان البطاقة.
* `Dashboard.id` و`Dashboard.name`: ترتيب اللوحات وعنوانها.
* `Mapping.parameter_id`: ربط الفلتر بالمتغير.
* `Tab.id`: ترتيب البطاقات حسب التبويب.
* `Tag.type`: تصنيف المتغير.
* `id` و`name` في `collections.json`، و`id` و`name` و`table.name` في `fields.json`.

## الفحوص (البند د)

`git merge main`: لا جديد (`main` على `12b6453`). ثم `just check` كاملاً في الـworktree على `c65aae5`:

| الفحص | النتيجة |
|---|---|
| `scripts/check-rules.sh` والاختبار الذاتي | نجح |
| `cargo fmt --all -- --check` | نجح |
| `cargo clippy --workspace --all-targets -- -D warnings` | نجح |
| `cargo test --workspace` | نجح: 434 اختباراً بلا فشل. في `metabase-import`: 68 وحدة (3 جديدة)، و9 تكامل (1 جديد)، و4 لسكربت التصدير |
| `npm run typecheck` و`npm run lint` | نجحا |
| `npm run test` | نجح (311) |
| `npm run build` | نجح |

* `just mem`: **لم يُشغَّل**. الأداة خارج مسار الاستعلام، وملف المسار يقول إنه لا يلزم.
* **لم يُجرَّب على التصدير الحقيقي**، لأن المسار يمنع فتحه. الاختبار على تصدير مصنوع يعيد الخطأ نفسه ثم يمر.

## الافتراضات والأسئلة المفتوحة

1. **قد يظهر خطأ آخر بعد هذا.** التحليل يتوقف عند أول خطأ في أول ملف فاشل، فلم يكن ممكناً أن يظهر ما بعده. على المالك أن يعيد التجربة الجافة بالأمر نفسه. إن توقفت مرة أخرى، فالرسالة تذكر الملف والسطر.
2. **القيمة `null` في حقل له قيمة افتراضية ما زالت تُرفض:** `display` و`visualization_settings` و`parameters` و`dashcards` و`tabs` و`parameter_mappings` و`row` و`col` و`size_x` و`size_y`. الافتراض: Metabase يحفظها دائماً بقيمة، وسكربت التصدير لا يضيف `null`. لم أغيّرها حتى لا يُكتب كود لحالة لم تظهر.
3. **«بطاقة بلا سؤال»** تشمل كل `card_id: null`: النص والعنوان، وأيضاً بطاقة الرابط وزر الإجراء إن وُجدا. لذلك نص السطر في التقرير «نص أو عنوان أو رابط».
4. **تغيّر سلوك صغير:** بطاقة سؤال مضمّنة فيها `id` و`name` لكن شكل استعلامها غريب كانت تُفشل الملف كله. الآن تُقرأ `None`، ويُؤخذ السؤال من `cards.json`.
5. السطر يظهر للوحات الجديدة فقط. لوحة لم تُنقل لا يُذكر فيها شيء عن بطاقاتها النصية، لأن اللوحة كلها لم تُنقل.
