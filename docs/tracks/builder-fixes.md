# المسار: builder-fixes

| | |
| --- | --- |
| المرحلة | الإصدار الثاني، مطابقة Metabase 4: ما بقي من المنشئ والأسماء (الخطة 2.23) |
| الفرع | `track/builder-fixes` |
| الـworktree | `../mijhar-wt/builder-fixes` |
| يعتمد على | `main` بعد دمج `builder-web` و`builder-explorer` و`builder-import` |

## الهدف
ثلاثة أشياء صغيرة بقيت من تقارير المسارات الثلاثة.

**العقد:** `PROJECT_PLAN.md` القسم 8 فقرة "أسماء الجداول والأعمدة (الخطة 2.23)"، والقسم 10 سطر "أسماء الجداول والأعمدة". لا تغيّر العقد.

## الشرائح (اختبار فاشل أولاً في كل واحدة)
1. **رؤوس الأعمدة في المستعرض:** `frontend/src/components/DataTable.tsx` يقبل خاصية اختيارية لرسم رأس العمود (مثل `columnHeader?: (name: string) => ReactNode`)، و`TableView` يمرر الاسم والأصلي بجانبه بالمكوّن الموجود (`NamePair` أو ما يقابله) ودالة `displayName`. بلا الخاصية يبقى الجدول كما هو في كل مكان آخر. التفصيل في `docs/reports/builder-explorer.md`.
2. **سكربت التصدير:** `scripts/metabase-export.jq` يُبقي `display_name` للجداول والحقول، و`tools/metabase-import/tests/export_script.rs` يتوقعه بدل حذفه. لا مفتاح آخر.
3. **الوضع الداكن:** لقطات صفحة الجدول بالأسماء ونموذج التسمية في الوضع الداكن، بالعربية، بعرض 1440 و390. أصلح ما يظهر خطؤه في ملفات المستعرض.

## الأداء
لا طلب جديد، ولا كاش، ولا مكتبة. الحزمة الأولى قبل وبعد في التقرير.

## الملفات المسموح تعديلها
* `frontend/src/components/DataTable.tsx` واختباره.
* `frontend/src/features/explorer/**`.
* `scripts/metabase-export.jq` و`tools/metabase-import/tests/export_script.rs`.
* `docs/tracks/builder-fixes.md` و`docs/reports/builder-fixes.md` و`docs/reports/builder-fixes/*.png`.

**الممنوع:** لا `crates/`، ولا `frontend/src/features/builder/` ولا `editor/`. لا تفتح `target/metabase-export`.

## الفحوص
* `export CARGO_TARGET_DIR="$PWD/target"` (يعدّل اختبار Rust).
* `just check` كاملاً.
* فحص بالنظر: أربع لقطات على الأكثر تحت 150 KB. MariaDB خاص على 33511، وخادم على 8171، وVite على 5221. الإيقاف بالـPID، وحذف الحاوية بعده. لا تلمس 8080.

## الإغلاق
كما في `AGENTS.md` البند و: دمج `main`، ثم `just check`، ثم `--ff-only`، ثم حذف `target/` والحاوية، والتقرير بالعربية في `docs/reports/builder-fixes.md` قبل الدمج.
