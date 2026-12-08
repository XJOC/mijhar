# المسار: web-switcher

| | |
| --- | --- |
| المرحلة | إصلاح بعد v1: مبدّل المشروع في محرر البطاقة ومحرر اللوحة |
| الفرع | `track/web-switcher` |
| الـworktree | `../mijhar-wt/web-switcher` |
| يعتمد على | `main` |
| يعمل بالتوازي مع | لا مسار آخر يعدّل `frontend/src/features/workspace/` |

## الهدف
في تجربة النقل (ستة مشاريع) فتح المالك محرر بطاقة، فعرض مبدّل المشروع في الشريط العلوي مشروعاً غير مشروع اللوحة: آخر مشروع اختاره، أو أول مشروع في القائمة.

السبب: `useCurrentProject` يقرأ رقم اللوحة من المسار `/dashboards/:id` وحده. هذه المسارات الثلاثة تحمل رقم اللوحة ولا يُقرأ منها:
* `/admin/dashboards/:id` (محرر اللوحة)
* `/admin/dashboards/:id/widgets/new` (بطاقة جديدة)
* `/admin/widgets/:id?dashboard=<id>` (تعديل بطاقة)

## القرار
* في المسارات الثلاثة، المشروع المعروض في المبدّل هو مشروع اللوحة التي يحررها المستخدم، والشجرة الجانبية تفتح مجلد تلك اللوحة.
* بطاقة مشروعها غير مشروع لوحتها (`widgets.project_id`): المبدّل يبقى على مشروع اللوحة. مشروع البطاقة مكانه قائمة "المشروع" داخل المحرر.
* `?dashboard=` يُقرأ في مسار تعديل البطاقة وحده، لا في أي مسار آخر.
* رقم غير صالح (ليس عدداً صحيحاً موجباً، أو لوحة لا يراها المستخدم) يُعامل كأن المسار بلا لوحة: يعود الاختيار إلى آخر مشروع اختاره المستخدم ثم الأول، كما اليوم.

## الملفات المسموح تعديلها
* `frontend/src/features/workspace/currentProject.ts` و`currentProject.test.ts`
* `frontend/src/features/workspace/useCurrentProject.ts`
* `docs/reports/web-switcher.md`

**الممنوع:** لا تلمس `crates/` ولا `ar.json` ولا أي ملف آخر. لا حزمة جديدة.

## الشريحة (الاختبار الفاشل أولاً: شغّله على الكود القديم وانسخ فشله في التقرير)
* دالة صافية في `currentProject.ts` تأخذ المسار ونص الاستعلام (`pathname` و`search`) وتعيد `RoutePlace`، بـ`matchPath` كما في `pageLayout.ts`. `useCurrentProject` يستعملها بدل `useMatch` مرتين.
* `pickProject` لا يتغير.

**اختبارات `vitest`:**
* `/dashboards/21` و`/admin/dashboards/21` و`/admin/dashboards/21/widgets/new` و`/admin/widgets/5?dashboard=21` تعيد كلها اللوحة 21.
* `/admin/widgets/5` بلا `dashboard`، وبقيم `abc` و`0` و`-1` و`1.5`: بلا لوحة.
* `/admin/users?dashboard=21`: بلا لوحة.
* `/projects/3/tables/orders`: المشروع 3.
* مع `pickProject`: مسار تعديل بطاقة في لوحة المشروع 2 يختار المشروع 2 ولو كان آخر اختيار المستخدم المشروع 1.

## شرط القبول
* `just check` يمر، و`git status --short` فارغ قبل الدمج.
* **لا تحقق بصري ولا خادم:** الخادم على المنفذ 8080 يحمل بيانات المالك. لا تفتحه، ولا تشغّل خادماً آخر، ولا تقرأ `target/` في مجلد `main`.
* **قاعدة القرص (AGENTS.md و-10):** هذا مسار واجهة، فيبني في المجلد المشترك: `export CARGO_TARGET_DIR="$PWD/../target"`، وقبل أول `just check` نفّذ `cargo clean -p bi-engine -p bi-store -p bi-server -p metabase-import`.
* ادمج المسار بنفسك حسب AGENTS.md القسم و-2. تقرير الإغلاق في `docs/reports/web-switcher.md`.
