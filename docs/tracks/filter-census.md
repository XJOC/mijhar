# المسار: filter-census

| | |
| --- | --- |
| المرحلة | 7 (قياس Field Filters قبل قرار دعمها) |
| الفرع | `track/filter-census` |
| الـworktree | `../mijhar-wt/filter-census` |
| يعتمد على | `risk-mbql5` و`metabase-safe-export` (مدموجان) |
| يعمل بالتوازي مع | مسارات التصميم `design-*` (لا تعدّل كوداً) |

## الهدف
القياس على Metabase الحقيقي (`docs/reports/risk-mbql5.md`): 107 من 176 سؤال SQL تستعمل Field Filter، وهو العائق الوحيد في أسئلة SQL. الخطة (القسم 7 البند 5، والقسم 10) تقول إنها تُحوَّل يدوياً، وكُتب ذلك قبل معرفة العدد.

قرار المدير: Field Filters تُدعم **في أداة النقل** لا في المحرك: يُعاد كتابة `{{tag}}` عند النقل إلى كتلة اختيارية بصيغة مِجهَر على العمود الحقيقي. المحرك وقالبه لا يتغيران. لكن قبل بناء ذلك يلزم معرفة ما يستعمله المالك فعلاً، والتصدير الحالي يحذف ما يلزم لمعرفته (`widget-type` و`dimension`). هذا المسار يجمع الأعداد فقط، ولا يبني التحويل.

## قرارات محسومة (من المدير)
* التصدير يُبقي في كل متغير: `type` و`display-name` و`widget-type` و`dimension` و`required`. لا `default` ولا `id`.
* ملف جديد `fields.json`: لكل حقل يشير إليه `dimension` في أي متغير: `id` و`name` و`base_type` و`table.name` و`table.schema` فقط. من `GET /api/field/<id>`، مرشحاً بقائمة السماح قبل القرص كغيره. لا `fingerprint` ولا `has_field_values` ولا قيم.
* `dimension` بشكليه: `["field", 123, null]` و`["field", {...}, 123]`. إن كان المرجع اسماً لا رقماً، يُعدّ في سطر مستقل ولا يُطلب.
* تقرير القياس يضيف، أعداداً فقط:
  * عدد متغيرات Field Filter لكل `widget-type`.
  * عددها لكل `base_type` للحقل.
  * كم متغيراً بلا حقل معروف (غائب عن `fields.json` أو مرجع بالاسم).
  * كم سؤالاً فيه أكثر من Field Filter واحد.
  * كم متغيراً منها مربوط بفلتر لوحة.
* لا اسم جدول ولا اسم عمود ولا اسم سؤال في المخرجات.

## الملفات المسموح تعديلها
* `scripts/metabase-export.sh` و`scripts/metabase-export.jq`
* `crates/bi-engine/examples/metabase_risk/**` و`crates/bi-engine/tests/metabase_risk.rs` و`crates/bi-engine/tests/fixtures/metabase-export/**`
* `tools/metabase-import/tests/export_script.rs` و`tools/metabase-import/tests/import.rs` و`tools/metabase-import/tests/fixtures/**`: فقط ما يلزم ليبقى اختبار الترشيح صحيحاً
* `docs/deploy/metabase.md`: ما يُحفظ الآن

لا تلمس `tools/metabase-import/src/` ولا `crates/bi-engine/src/` ولا `frontend/`. لا مكتبة جديدة. **لا تفتح `target/metabase-export` في مجلد `main` ولا تنسخه، ولا تتصل بأي Metabase.**

## الشرائح (commit لكل شريحة، والاختبار الفاشل أولاً)

### 1. التصدير يُبقي ما يلزم
قائمة السماح والملف `fields.json`. **اختبار بلا شبكة** على مجلد `file://` كما في `export_script.rs`: الحقول المطلوبة موجودة، و`fingerprint` و`default` غائبان، والحقل يُطلب مرة واحدة ولو تكرر.

### 2. الأعداد في التقرير
**اختبار** على التصدير المصنوع: متغيرات بثلاثة أنواع `widget-type` على الأقل، وبالشكلين، ومتغير بلا حقل، وسؤال بمتغيرين. التقرير القديم (بلا `fields.json`) يبقى يعمل ويطبع أن الملف غائب.

## شرط القبول
* `just check` يمر، و`git status --short` فارغ قبل الدمج.
* لم يُجرَّب على Metabase حقيقي: اكتب ذلك صراحة. المالك يعيد التصدير ويلصق الأعداد.
* قاعدة القرص (AGENTS.md و-10): `export CARGO_TARGET_DIR="$PWD/target"`، وبعد الدمج احذف `target/`.
* ادمج نفسك حسب AGENTS.md القسم و-2، وتقرير الإغلاق في `docs/reports/filter-census.md`، وفيه الأوامر الأربعة التي يشغّلها المالك بعد الدمج.
