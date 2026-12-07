# المسار: risk-mbql5

| | |
| --- | --- |
| المرحلة | 1 (أداة قياس الخطر لا تقرأ شكل Metabase الحالي) |
| الفرع | `track/risk-mbql5` |
| الـworktree | `../mijhar-wt/risk-mbql5` |
| يعتمد على | `metabase-safe-export` (مدموج) |
| يعمل بالتوازي مع | مسارات التصميم `design-*` (لا تعدّل كوداً) |

## الهدف
المالك صدّر Metabase الحقيقي، وأداة القياس طبعت:
```text
cards: 298
  sql questions: 0
  gui questions: 0
  unrecognized: 298
dashboards: 14
dashboard filters: 23 (19 mapped to cards)
```
السبب: كل الأسئلة بشكل MBQL 5، والأداة تقرأ الشكل القديم (`dataset_query.type = "native"`) وحده. هذا ما توقعه البند 3 من "الأسئلة المفتوحة" في `docs/reports/engine-template.md`.

شكل التصدير الحقيقي، بأسماء المفاتيح فقط (المدير لم يقرأ قيماً):
* `dataset_query` في كل الأسئلة الـ298: `database` و`stages[]`، بلا `type` وبلا `native` في الأعلى.
* كل مرحلة فيها `lib/type`: 176 مرحلة `mbql.stage/native` و133 مرحلة `mbql.stage/mbql` (المجموع 309، فبعض الأسئلة بأكثر من مرحلة).
* المرحلة native فيها `native` (نص SQL) و`template-tags.<name>.type` و`display-name`.

أداة النقل `tools/metabase-import/src/export.rs` تقرأ هذا الشكل أصلاً: اقرأها قبل أن تكتب، وطابق قاعدتها في تحديد SQL السؤال.

## الملفات المسموح تعديلها
* `crates/bi-engine/examples/metabase_risk/**`
* `crates/bi-engine/tests/metabase_risk.rs`
* `crates/bi-engine/tests/fixtures/metabase-export/**`: أسئلة مصنوعة يدوياً بالشكل الجديد

لا تلمس `tools/metabase-import/` ولا `scripts/` ولا `crates/bi-engine/src/`. لا مكتبة جديدة. **لا تفتح `target/metabase-export` في مجلد `main` ولا تنسخه: فيه نصوص المالك الحقيقية.** الاختبار على التصدير المصنوع وحده.

## الشريحة (والاختبار الفاشل أولاً)

### 1. الأداة تقرأ MBQL 5
* سؤال مرحلته الأولى `mbql.stage/native`: سؤال SQL، ونصه من `stages[0].native`، ومتغيراته من `template-tags` في المرحلة.
* سؤال مرحلته الأولى `mbql.stage/mbql`: سؤال مبني بالواجهة (`gui`).
* سؤال بمرحلة native تتبعها مراحل أخرى: يُعدّ في سطر مستقل في التقرير، لأن ما بعد المرحلة الأولى لا يُنقل.
* الشكل القديم يبقى مقروءاً.
* `unrecognized` يبقى لما لا يطابق أياً من الشكلين.
* التقرير يبقى أعداداً ونسباً فقط: لا اسم سؤال ولا نص SQL في المخرجات.

**اختبارات:** تصدير مصنوع فيه الشكلان، وسؤال بمرحلتين، ومتغير من نوع `dimension` في الشكل الجديد يُعدّ في `field filter questions`.

## شرط القبول
* `just check` يمر، و`git status --short` فارغ قبل الدمج.
* `just mem` لا يلزم: الأداة مثال (`example`) خارج مسار الاستعلام.
* قاعدة القرص (AGENTS.md و-10): `export CARGO_TARGET_DIR="$PWD/target"`، وبعد الدمج احذف `target/`.
* ادمج نفسك حسب AGENTS.md القسم و-2، وتقرير الإغلاق في `docs/reports/risk-mbql5.md`.
