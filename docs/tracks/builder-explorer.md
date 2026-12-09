# المسار: builder-explorer

| | |
| --- | --- |
| المرحلة | الإصدار الثاني، مطابقة Metabase 4: أسماء الأعمدة وزر المنشئ في المستعرض (الخطة 2.23) |
| الفرع | `track/builder-explorer` |
| الـworktree | `../mijhar-wt/builder-explorer` |
| يعتمد على | `main` بعد دمج `builder-store` و`builder-sql` |
| يعمل بالتوازي مع | `builder-web` و`builder-import` |

## الهدف
المدير يكتب اسماً مفهوماً لكل جدول وعمود، فيظهر بجانب الاسم الأصلي في المستعرض (وفي المنشئ عبر الدالة المشتركة). وفي صفحة الجدول زر يفتح المنشئ عليه.

**العقد:** `PROJECT_PLAN.md` القسم 8 فقرتا "أسماء الجداول والأعمدة" و"المحرر والمنشئ" (سطر "من المستعرض"). **التصميم:** `docs/design/builder.md` قسم "From the table explorer"، و`DESIGN.md` لما سواه. لا تغيّر العقد.

## الشرائح (اختبار فاشل أولاً في كل واحدة)
1. **العرض:** قائمة الجداول ورؤوس الأعمدة تعرض الاسم والأصلي بجانبه بخط mono، بدالة اسم العرض من `builder-sql` (لا دالة ثانية). `GET /projects/:id/labels` بالتوازي مع `/schema`.
2. **التحرير:** للمدير في صفحة الجدول: الجدول وأعمدته وحقل لكل واحد (بحد 60 حرفاً)، وحفظ واحد بـ`PUT`، والحالات الأربع (القسم 4-ج). تصميم النموذج من أنماط `DESIGN.md` الموجودة، مع جولة `impeccable critique` قبل الدمج.
3. **الزر:** "سؤال من هذا الجدول" للمدير على مشاريع `mysql`، رابط إلى `/editor/new?project=<id>&table=<name>` بلا كود من المنشئ.

## الأداء
* طلب الأسماء واحد لكل مشروع بكاش React Query لخمس دقائق، يشترك فيه المستعرض والمنشئ بالمفتاح نفسه. الحفظ يُبطله.
* نموذج التحرير في جزء يُحمَّل عند الطلب. سجّل الحزمة الأولى قبل وبعد.

## الملفات المسموح تعديلها
* `frontend/src/features/explorer/**` واختباراتها.
* `frontend/src/i18n/ar.json` و`en.json`: مفاتيح جديدة باللغتين.
* `docs/reports/builder-explorer.md` و`docs/reports/builder-explorer/*.png`.

**الممنوع:** لا `crates/` ولا `tools/` ولا `frontend/src/features/editor/` ولا `frontend/src/features/builder/` (مسار `builder-web`؛ إن احتجت تغييراً في دالة مشتركة فاكتبه في التقرير).

## الفحوص
* `export CARGO_TARGET_DIR="$PWD/../target"`، و`cargo clean -p bi-engine -p bi-store -p bi-server -p metabase-import` قبل أول `just check`.
* `just check` كاملاً.
* فحص بالنظر: قائمة الجداول وصفحة الجدول بالأسماء، ونموذج التحرير، بالعربية والإنجليزية، بعرض 1440 و390، ست لقطات على الأكثر تحت 150 KB. MariaDB خاص على 33513، وخادم على 8172، وVite على 5222. الإيقاف بالـPID، وحذف الحاوية بعده. لا تلمس 8080.

## الإغلاق
كما في `AGENTS.md` البند و، والتقرير بالعربية في `docs/reports/builder-explorer.md` قبل الدمج.
