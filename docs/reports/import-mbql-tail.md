# تقرير مسار import-mbql-tail

## ما تغيّر

### الشريحة 1: `%` و`_` و`\` في نص البحث
* `tools/metabase-import/src/mbql/write/cond.rs`: صار `contains` و`does-not-contain` و`starts-with` و`ends-with` يهرّب `!` و`%` و`_` في النص بحرف `!` ويكتب `ESCAPE '!'` بعد النمط (مع `LOWER(...)` حين `case-sensitive` = false). الشرطة العكسية تبقى حرفاً عادياً (تضاعفها دالة `text` كسائر القيم). حُذف الرفض القديم "a LIKE wildcard in a typed text".
* `write/live/cases.rs`: تسع حالات حية (نص فيه `%` أو `_` أو `!` أو `\`، وبداية ونهاية وعدم احتواء وبلا حساسية حالة).

### الشريحة 2: `relative-time-interval`
* المعنى مأخوذ من كود Metabase المفتوح (فرع master، قُرئ بتاريخ 2026-12-09):
  * `src/metabase/lib/schema/filter.cljc` السطور 172-182: الصيغة `[:relative-time-interval opts col value bucket offset-value offset-bucket]`، والأعداد صحيحة فقط، بلا خيارات (لا `include-current`).
  * `src/metabase/lib/filter/desugar.cljc` السطور 128-148 (`desugar-relative-time-interval`): إن كانت `value` سالبة فالحدّ الأدنى `relative-datetime(value, bucket)` والأعلى `relative-datetime(0, bucket)`؛ وإلا الأدنى `relative-datetime(1, bucket)` والأعلى `relative-datetime(value + 1, bucket)`؛ ثم يُضاف إلى الحدّين معاً `interval(offset-value, offset-bucket)`، والشرط `col >= الأدنى AND col < الأعلى`.
  * هذا يطابق `time-interval` بلا `include-current` ثم إزاحة الحدّين. لذلك أعيد استعمال `interval::bounds` وأُضيفت `interval::relative_bounds`.
* `read/filter.rs` و`ast.rs` (`Filter::RelativeInterval`)، `write/interval.rs`، `write/cond.rs` (دالة `range` مشتركة مع `time-interval`)، `write/definition/{walk,conditions}.rs` (لا تعريف للمنشئ لها: يُرفض بـ`Unfit`).
* القيمة 0 تُرفض كما يُرفض `time-interval` (Metabase يعطي مدى فارغاً)، وكذلك `current` والوحدات غير اليوم والشهر والربع والسنة (الأسبوع والساعة...)، و`not` فوقها.
* حي: أربع حالات بالأيام محسوبة باليد، وثلاث بالشهر والربع والسنة تُقارن بعدّ تقويمي مستقل.

### الشريحة 3: `Donors__id is not in the source`
* **السبب:** Metabase يسمّي عمود الربط الصريح `<alias>__<column>` في ناتج السؤال، والمترجم كان يكتب في ناتج السؤال المصدر اسم العمود وحده (`id`). فسؤال مبني على ذلك السؤال يسمّي العمود بـ`Donors__id` فلا يجده بين أعمدة المصدر. الإصلاح في `write/select.rs` (`named`): عمود بـ`join-alias` يأخذ اسم `<alias>__<column>` في قائمة الأعمدة والتقسيم.
* تغيّر نتيجةً لذلك اسم عمود التقسيم/الاختيار من جدول مربوط في اختبارين (`write/mod.rs`): `Customers__region` و`Orders__total`.
* الربط الضمني (`source-field`) لم يُمسّ: اسمه بلا بادئة.
* اختبار وحدة وحالتان حيتان (الشريحة 4 تحتويهما).

### الشريحة 4: ربط يضيف أعمدة
* `scripts/metabase-export.sh` و`.jq`: نوعان جديدان `table-fields` و`merge-fields`. التصدير يطلب `table/<id>/query_metadata` لكل جدول يستعمله سؤال مصدراً أو ربطاً، ويحفظ في `fields.json` `id` و`name` و`base_type` و`table_id` فقط، بلا `visibility_type` = `sensitive` أو `retired`. الحقل الذي سمّاه سؤال يبقى بسجله الأغنى.
* `tests/export_script.rs`: اختبار جديد (أربعة مفاتيح فقط، ولا أثر للحساس والمتقاعد ولا للإحصاءات)؛ وعُدّلت اختبارات قديمة: `raw_table` يحمل أعمدة، وصارت `curl` الوسيطة تقرأ `query_metadata` من `table/<id>`، وقائمة اللوحات من `dashboard-list` في كل الاختبارات.
* `write/select.rs`: حين لا يكون في المرحلة `fields` ولا تعابير، يكتب الربط ذو `fields` = `all` أو الغائب أعمدة جدوله من `fields.json` بالاسم `<alias>__<column>` بترتيب رقم العمود. `none` لا يضيف شيئاً، وقائمة `fields` في الربط تُكتب بأسمائها. أعمدة جدول غير موجودة في التصدير تُرفض.
* **ما بقي مرفوضاً:** مرحلة فيها `fields` أو تعابير مع ربط يضيف أعمدة (أيّهما يعتمد Metabase وموضع التعابير ليس في القواعد)، وجدول أساسي بلا `fields` (بطاقة 5 «All the rows» تبقى مرفوضة كما في الاختبار الحالي)؛ فالربط الذي يضيف أعمدة يُترجم حالياً على سؤال مصدر معروف الأعمدة.
* حي: حالتان تعبران عن عمود الربط في المرحلة التالية.

### الشريحة 5
* لا تغيير في العدّاد أو شكل التقرير.

### ملفات أخرى
* `write/live.rs`: الاختبار الحي يرجع مبكراً حين لا يبدأ الرابط بـ`mysql://`، لأن `scripts/test-db.sh` يكرر أمر cargo نفسه ضد PostgreSQL فكان يفشل هناك قبل هذا المسار أيضاً.

## الفحوص
* `just check` كاملاً بعد دمج `main`: نجح (fmt وclippy والاختبارات وtypecheck وlint وbuild للواجهة وcheck-rules).
* اختبارات الأداة: نجحت ضمن `just check` (282 اختبار وحدة، وexport_script بـ12 اختباراً).
* الاختبار الحي `scripts/test-db.sh -p metabase-import --features metabase-import/live-db -- generated_sql` بالمنافذ 33481 و33482 و33483: نجح على MySQL 8 وعلى MariaDB 11 (مرّتان فعليتان)، والمرة الثالثة (PostgreSQL) يعود الاختبار فيها مبكراً بلا تنفيذ. أُزيلت الحاويات.
* `just mem` لم يُشغَّل: المسار لا يمس مسار استعلام المحرك.

## افتراضات وأسئلة مفتوحة
* ترتيب أعمدة الجدول المربوط بالرقم (`id`) لا بموقع العمود في قاعدة البيانات، لأن التصدير لا يحفظ الموقع؛ قد يختلف الترتيب عن Metabase إن لم يتبع الترقيم الموقع.
* التصدير القديم لا يحمل أعمدة كل الجدول: إن ذكر سؤال بعض أعمدة جدول فقط في تصدير قديم، يُكتب الربط بتلك الأعمدة وحدها. إعادة التصدير بالسكربت الجديد تعالج ذلك. لا علامة في الملفات تميّز التصدير الكامل.
* `query_metadata` هو المسار المعتمد لأعمدة الجدول (لم يُجرَّب على Metabase حقيقي بحكم المنع).
* الأعمدة بـ`visibility_type` = `hidden` تُحفظ كما طلب ملف المسار (يُستثنى الحساس والمتقاعد فقط).
