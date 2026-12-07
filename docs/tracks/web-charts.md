# المسار: web-charts

| | |
| --- | --- |
| المرحلة | 6 (مكونات العرض، بلا شاشات) |
| الفرع | `track/web-charts` |
| الـworktree | `../mijhar-wt/web-charts` |
| يعتمد على | `web-shell` (مدموج) |
| يعمل بالتوازي مع | `web-errors` في الواجهة |
| يفتح الطريق لـ | `web-dashboards` و`web-editor` و`web-explorer` |

## الهدف
المكونات التي تعرض نتيجة استعلام: الرسوم الأربعة، وبطاقة KPI، وجدول افتراضي للصفوف الكثيرة، مع اختبارات لمنطقها. بلا شاشات وبلا طلبات API. المرجع: الأقسام 3 و4-ج و7 (البند 3: شكل النتيجة) و9 في `PROJECT_PLAN.md`.

## الملفات المسموح تعديلها
* `frontend/src/features/dashboards/charts/**` و`frontend/src/components/DataTable*` (جديدة)
* `frontend/src/api/types.ts` و`frontend/src/i18n/ar.json` و`frontend/src/styles/tokens.css`: إضافة فقط
* `frontend/package.json` و`frontend/package-lock.json` و`frontend/vite.config.ts` و`frontend/tsconfig.json`
* `justfile`: إضافة سطر اختبارات الواجهة إلى `check-web` فقط
* `scripts/approved-deps.txt`: سطر `npm vitest` فقط

الحزم المسموحة: `chart.js` و`@tanstack/react-table` و`@tanstack/react-virtual`، و`vitest` للاختبارات (معتمدة في القسم 3). لا غلاف React لـChart.js، ولا مكتبة اختبار مكونات، ولا `jsdom`. لا تلمس `App.tsx` ولا `features/auth` ولا `api/client.ts` ولا `api/queryClient.ts`: مسار `web-errors` يعمل فيها.

## قواعد خاصة بالمسار
* الأنواع في `api/types.ts`، مطابقة للخطة:
  * `QueryResult { columns: string[]; rows: Cell[][]; truncated: boolean }`، و`Cell = string | number | boolean | null`.
  * `VisualConfig { x: string | null; y: string[] }`، و`ChartType = 'kpi' | 'line' | 'bar' | 'area' | 'pie' | 'table'`.
* رقم قد يصل نصاً (الأعداد الكبيرة و`DECIMAL` الطويل يرسلها الخادم نصاً حتى لا يقصّها المتصفح): الرسم يحوّله إلى رقم للرسم، والجدول يعرضه كما وصل.
* **المنطق دوال صافية بلا DOM، وهي التي تُختبر:** تحويل `QueryResult` و`VisualConfig` إلى بيانات Chart.js، وحساب KPI، وتنسيق الأرقام. المكوّن نفسه رقيق.
* مكوّن واحد يملك دورة حياة Chart.js (إنشاء وتحديث وإتلاف)، وتُسجَّل فقط الأجزاء المستعملة من Chart.js حتى يبقى الحجم صغيراً.
* ألوان الرسوم من `tokens.css` وحده. الأرقام والتواريخ بـ`tabular-nums`. محور الرسم يتبع اتجاه الصفحة.
* KPI: عمود واحد = القيمة. عمودان (`current_value` و`previous_value`) = نسبة التغير بسهم ولون. `previous_value` صفر أو فارغ: تُعرض القيمة بلا نسبة.
* الجدول يرسم الصفوف الظاهرة فقط (`react-virtual`)، ويعرض `null` بعلامة مميزة لا بنص فارغ.
* نتيجة بلا صفوف، أو `VisualConfig` يشير إلى عمود غير موجود: المكوّن يعرض `EmptyState` أو رسالة خطأ مترجمة، ولا يرمي استثناء.
* لا بيانات وهمية في كود المنتج. بيانات الاختبار في ملفات الاختبار فقط.

## الشرائح (commit لكل شريحة على الأقل)

### 1. Vitest
إعداد `npm run test`، وإضافته إلى `check-web`.

### 2. الأنواع والدوال الصافية باختباراتها
**اختبارات:** سلسلة واحدة وعدة سلاسل، وعمود مفقود، وقيم `null`، ورقم وصل نصاً، ونتيجة فارغة، و`pie` بعمود قيمة واحد، وKPI بعمود وبعمودين وبسابق صفر وبتغير سالب، وتنسيق عدد كبير وعشري.

### 3. مكونات الرسم وبطاقة KPI

### 4. `DataTable`

## شرط القبول
* `just check` يمر، وفيه اختبارات الواجهة (شغّل `cd frontend && npm ci` مرة واحدة قبله).
* التقرير يذكر حجم الواجهة بعد `npm run build` (gzip) قبل المسار وبعده. المكونات غير مستعملة في شاشة بعد، فاذكر كيف قست أثر Chart.js على الحجم.
* لا ملف فوق 350 سطراً ولا دالة فوق 60 (يفرضهما ESLint).
* ادمج نفسك حسب AGENTS.md القسم و-2، وتقرير الإغلاق في `docs/reports/web-charts.md`.
