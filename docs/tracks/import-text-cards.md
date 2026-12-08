# المسار: import-text-cards

| | |
| --- | --- |
| المرحلة | 7 (أداة النقل تتوقف عند أول لوحة حقيقية) |
| الفرع | `track/import-text-cards` |
| الـworktree | `../mijhar-wt/import-text-cards` |
| يعتمد على | `import-field-filters` (مدموج) |
| يعمل بالتوازي مع | `fake-fill` (سكربتات ووثائق فقط)، ومسارات التصميم `design-*` |

## الهدف
المالك شغّل التجربة الجافة على التصدير الحقيقي فتوقفت:
```text
ERROR metabase_import: metabase-import failed error=target/metabase-export/dashboards/21.json is not a Metabase export file source="missing field `id` at line 7 column 16"
```
السبب (المدير فحص أسماء المفاتيح وأنواعها فقط، ولم يقرأ قيماً): بطاقات النص والعناوين في لوحات Metabase تأتي في `dashcards[]` بـ`card_id: null` و`card: {}` (كائن فارغ بعد قائمة السماح في `scripts/metabase-export.jq`). `Card` في `tools/metabase-import/src/export.rs` يطلب `id` و`name`، فيفشل تحليل الملف كله.

الحجم في التصدير الحقيقي: 77 بطاقة كهذه في 10 لوحات من 14. كلها `card_id: null` و`card` بلا أي مفتاح.

## الملفات المسموح تعديلها
* `tools/metabase-import/src/**`
* `tools/metabase-import/tests/**` وما تحتها من ملفات تصدير مصنوعة

لا تلمس `scripts/` ولا `crates/`. لا مكتبة جديدة. **لا تفتح `target/metabase-export` في مجلد `main` ولا تنسخه: فيه نصوص المالك الحقيقية.** الاختبار على تصدير مصنوع وحده.

## الشريحة (والاختبار الفاشل أولاً)

### 1. بطاقة بلا سؤال لا توقف النقل
* `dashcard` فيه `card_id: null` يُقرأ بلا خطأ، أياً كان ما في `card` (`{}` أو `null` أو غائب أو كائن ناقص).
* لا يُنقل إلى مِجهَر: لا بطاقة نص في الخطة. يُعدّ في تقرير النقل بسطر لكل لوحة: عدد البطاقات النصية المتروكة. بلا نص البطاقة.
* `dashcard` فيه `card_id` رقم و`card` ناقص أو فارغ: يُؤخذ السؤال من `cards.json` كما تفعل `plan.rs` الآن، ولا يفشل التحليل.
* ترتيب باقي البطاقات ومواضعها لا يتغير بعد إسقاط النصية.
* راجع بقية الحقول الإلزامية في `export.rs` بالمنطق نفسه: حقل قد يغيب في تصدير حقيقي ولا يلزم النقل لا يوقف الملف كله. اذكر في التقرير كل حقل غيّرته ولماذا.

**اختبارات:** لوحة مصنوعة فيها بطاقة سؤال، وبطاقة `card: {}`، وبطاقة `card: null`؛ التحليل ينجح، والخطة فيها بطاقة السؤال وحدها، والتقرير يعدّ اثنتين متروكتين.

## شرط القبول
* `just check` يمر، و`git status --short` فارغ قبل الدمج.
* `just mem` لا يلزم: الأداة خارج مسار الاستعلام.
* قاعدة القرص (AGENTS.md و-10): `export CARGO_TARGET_DIR="$PWD/target"`، وبعد الدمج احذف `target/`.
* ادمج نفسك حسب AGENTS.md القسم و-2، وتقرير الإغلاق في `docs/reports/import-text-cards.md`.
