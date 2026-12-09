# المسار: drill-web

| | |
| --- | --- |
| المرحلة | الإصدار الثاني، مطابقة Metabase البند 5: صفوف النقر، الواجهة (الخطة 2.24) |
| الفرع | `track/drill-web` |
| الـworktree | `../mijhar-wt/drill-web` |
| يعتمد على | `main` بعد دمج `drill-server` (الملف `crates/bi-store/migrations/008_drill_share.sql` موجود) |
| يعمل بالتوازي مع | `share-xlsx` (خادم)، ومنشئ الأسئلة في محادثة أخرى (يعدّل `features/editor/` أيضاً) |

## الهدف
اليوم يفلتر النقر على العلامة اللوحة فقط (مسار `web-drill-filter`). بعد هذا المسار: العلامة في بطاقة لها مصدر صفوف تفتح صفحة الصفوف (أو قائمة بالإجراءين)، ومحرر البطاقة فيه تبويب "الصفوف عند النقر" ومفتاح "السماح بالنقر على هذه البطاقة" وسطر الربط.

**العقد:** `PROJECT_PLAN.md` القسم 8: حقول الخطة 2.24 في Widget (`rows` و`rows_sql` و`click`)، وفقرة "صفوف النقر (الخطة 2.24)". التصميم: `docs/design/drill.md` أقسام "What a click does" و"The mark menu" (عنصر "عرض الصفوف")، و"The rows page" و"States of the rows page"، و"Keyboard" و"Touch" و"Phone" (ما يخص الصفوف)، و"In the card editor". الصفحة المرجعية `docs/design/drill-comp.html` (`?view=rows`).

## الشرائح (اختبار فاشل أولاً حيث تُختبر دالة صافية)
1. **من يقبل النقر:** وسّع دالة `web-drill-filter` الموجودة في `features/dashboards/drill.ts` (لا دالة ثانية): الإجراءات الممكنة لعلامة = فلترة (كما هي) و/أو صفوف (`rows: true`). `click: "off"` يطفئ الاثنين. إجراء واحد يعمل فوراً، واثنان يفتحان القائمة، واللمس يفتح القائمة دائماً. سطر التلميح "انقر لعرض الصفوف" أو "انقر لعرض الخيارات".
2. **صفحة الصفوف:** المسار `/dashboards/:id/rows?card=&col=&value=` مع فلاتر اللوحة، يُحمَّل عند الطلب (`lazy`). الرأس والعنوان بالقيمة، وشرائح النطاق للقراءة فقط، والجدول من جدول المستعرض الموجود (TanStack Table وVirtual) بلا فرز ولا بحث، والتذييل (العدد، أو "أول 1,000 صف…"، ووقت القراءة)، و"تنزيل CSV" عبر `rows.csv` وكاتب التنزيل الموجود (`exportCsv.ts`). الحالات الخمس في "States of the rows page". الرجوع يعيد التركيز والتمرير إلى العلامة.
   * **اختبارات `vitest`:** بناء رابط الصفحة من النقرة وقراءته (القيمة العربية والفلاتر)، ونص التذييل عند الحد وتحته.
3. **المحرر:** تبويب "الصفوف عند النقر" بجانب SQL البطاقة، بمحرر SQL نفسه و"تشغيل" يعاين عبر `preview-sql` بقيمة واحدة. مفتاح "السماح بالنقر على هذه البطاقة" (`click`). سطر الربط تحت المحاور كما في "In the card editor". الحفظ يرسل `rows_sql` (أو `null`) و`click`.
4. **`DESIGN.md`:** انقل إليه القواعد التي بنيتها وحدها من `drill.md` بأسلوبه، بجانب ما نقله `web-drill-filter`.

## الأداء
* لا طلب قبل النقر: ما يُنقر يُعرف من `GET /dashboards/:id` الموجود. صفحة الصفوف طلب واحد، والتنزيل طلب واحد عند الضغط.
* الصفوف لا تُحفظ في كاش React Query بعد مغادرة الصفحة (`gcTime` قصير)، لأنها حتى 256 KB والعودة إليها قراءة طازجة بحسب التصميم.
* صفحة الصفوف وتبويب المحرر في أجزاء تُحمَّل عند الطلب. سجّل الحزمة الأولى قبل وبعد.

## الملفات المسموح تعديلها
* `frontend/src/features/dashboards/**` و`frontend/src/features/editor/**` واختباراتها.
* `frontend/src/features/explorer/**`: ما يلزم فقط لإعادة استعمال الجدول بلا فرز وبحث، بلا تغيير في سلوك المستعرض.
* موضع تعريف المسارات (router) لسطر صفحة الصفوف.
* `frontend/src/api/**`: طلبات الصفوف وأنواعها.
* `frontend/src/i18n/ar.json` و`frontend/src/i18n/en.json`: مفاتيح جديدة باللغتين.
* `DESIGN.md`: القواعد المنقولة فقط.
* `docs/reports/drill-web.md` و`docs/reports/drill-web/*.png`.

**الممنوع:** لا تلمس `crates/` ولا `styles/tokens.css` ولا `frontend/src/features/admin/`.

## التعارض المتوقع
منشئ الأسئلة (محادثة أخرى) يعدّل `features/editor/`، و`share-pdf` يعدّل أدوات البطاقة في `features/dashboards/`. عند `git merge main` احفظ سطور الطرفين.

## الفحوص
* `just check` كاملاً (المجلد المشترك `CARGO_TARGET_DIR="$PWD/../target"`، و`cargo clean -p bi-engine -p bi-store -p bi-server -p metabase-import` قبل أول فحص).
* كاشف Impeccable: `.claude/skills/impeccable/scripts/impeccable detect --json frontend/src` بلا نتائج.
* **فحص بالنظر:** قاعدة MySQL من `scripts/test-db.compose.yml` باسم compose `mijhar-drill-web-db` ومنفذ 33525. الخادم `cargo run -p bi-server --features dev-login` على `BIND_ADDR=127.0.0.1:8183` مع `PUBLIC_URL=http://drill-web.localhost:5232`. الواجهة `DEV_API_PROXY=http://127.0.0.1:8183 npx vite --host 127.0.0.1 --port 5232`. بطاقة أعمدة لها مصدر صفوف وعمودها باسم فلتر، وأخرى بلا مصدر.
  * الصور (الوضع الداكن، بعد تحميل الخط، بحجم الشاشة، كل واحدة تحت 300 KB): قائمة العلامة بالإجراءين 1440x900، وصفحة الصفوف، وصفحتها مقطوعة عند 1,000، وتبويب المحرر، وصفحة الصفوف 390x844.
  * لا تلمس الخادم على 8080. أوقف ما شغّلته بالـPID، واحذف الحاوية بعد الدمج.

## الإغلاق
كما في `AGENTS.md` البند و: التقرير بالعربية في `docs/reports/drill-web.md`، ثم `git merge main`، ثم `just check`، ثم `--ff-only`، ثم إيقاف ما شغّلته.
