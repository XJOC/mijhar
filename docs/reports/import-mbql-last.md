# تقرير مسار import-mbql-last

## ما تغيّر
* `tools/metabase-import/src/mbql/write/select.rs`: حُذف رفض "a join that adds columns to a stage with fields or expressions". صار ترتيب أعمدة المرحلة ترتيب Metabase: مع `fields` تأتي أعمدتها بترتيبها (والتعابير المذكورة فيها فقط)، ثم أعمدة كل ربط بترتيب الربط مع حذف ما ذكرته `fields` من أعمدة الربط نفسه. بلا `fields` تأتي أعمدة المصدر ثم التعابير ثم أعمدة الربط (كان الكود يضع الربط قبل التعابير، وهذا يخالف Metabase فصُحّح). أعمدة الربط بالاسم `<alias>__<column>`.
* `write/mod.rs`: حُذف الاختبار القديم الذي يتوقع الرفض؛ أربعة اختبارات وحدة: ربط `none` مع `fields`، و`fields` مع تعبير وربط `all` (الترتيب وعدم التكرار)، وربط بقائمة أعمدة، وترتيب التعابير قبل الربط بلا `fields`.
* `write/live/cases.rs` و`write/live/nested.rs` (جديد) و`write/live.rs`: حالة حية جديدة (`fields` وتعبير وربط `all`)، ونُقلت حالات `nested` إلى ملف خاص لأن `cases.rs` تجاوز 350 سطراً.

## المرجع في Metabase (master، قُرئ بتاريخ 2026-12-09)
* `src/metabase/lib/stage.cljc` السطور 297-337 (`returned-columns-method ::stage`): فرع `field-cols` (السطور 315-321) يطبّق `add-cols-from-join` على كل ربط بالترتيب؛ والفرع الأخير (السطور 322-337) يجمع أعمدة المصدر ثم `expressions-metadata` ثم `all-joins-fields-to-add-to-parent-stage`. التجميع يتجاهل `fields` حين توجد تلخيصات (السطور 309-312).
* `stage.cljc` السطور 92-111 (`fields-columns`): `fields` بترتيبها، والتعبير فيها يبقى في موضعه.
* `stage.cljc` السطور 275-292 (`add-cols-from-join`): أعمدة الربط تُضاف بعد `fields` مع حذف ما يطابق عموداً في `fields` بالـalias نفسه.
* `src/metabase/lib/join.cljc` السطور 433-442 (`all-joins-fields-to-add-to-parent-stage`): أعمدة كل ربط بترتيب `:joins`، حسب `fields` الربط (`all` أو قائمة أو `none`).

## ما بقي مرفوضاً
* جدول الربط الذي لا أعمدة له في التصدير، وجدول أساسي بلا `fields`، والجدول المؤرشف: كما كان.
* لا يغطي الترتيب المقروء أي حالة أخرى رُفضت قبلاً؛ لم يُضف رفض جديد. المطابقة مع `fields` بالاسم (`<alias>__<column>`) لا بـ`lib.equality`.

## الفحوص
* `cargo fmt --all -- --check`، `cargo clippy --workspace --all-targets -- -D warnings`، `cargo test --workspace`، `npm run typecheck/lint/build`، `check-rules`: عبر `just check` (النتيجة في آخر سطر من رسالة الإغلاق).
* الاختبار الحي `generated_sql` بالمنافذ 33481-33483: نجح على MySQL وMariaDB (مرتان فعليتان؛ PostgreSQL يعود مبكراً كما في المسار السابق).
* `just mem` لم يُشغَّل: لا مساس بمسار الاستعلام.

## أسئلة مفتوحة
* ترتيب أعمدة الجدول المربوط ما زال بالرقم لا بموضع العمود (كما في المسار السابق).
* لم يُجرَّب على Metabase حقيقي.
