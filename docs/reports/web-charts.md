# تقرير إغلاق: web-charts

## الحالة
الشرائح الأربع منفّذة ومحفوظة في commits على `track/web-charts`. **لم يُدمج المسار في `main`**، والسبب في قسم "العائق" أدناه.

## العائق: `main` لا يُبنى
* `frontend/src/api/queryClient.ts` و`frontend/src/features/auth/LogoutButton.tsx` في `main` يستوردان `./session`، لكن `frontend/src/api/session.ts` لم يُضف إلى git في مسار `web-errors`. الملف موجود غير متتبَّع (`??`) في `../mijhar-wt/web-errors` فقط.
* النتيجة: `npm run build` يفشل على `main` (`UNRESOLVED_IMPORT`)، فيفشل `just check` في أي مسار يدمج `main`.
* الملف خارج حدود مساري، فلم أضفه إلى أي commit. نسخته محلياً دون commit حتى أشغّل الفحوص على عملي.
* **المطلوب:** commit لـ`frontend/src/api/session.ts` في `main` (من مسار `web-errors` أو مسار إصلاح). بعدها يُدمج هذا المسار بالخطوات المعتادة: `git merge main` ثم `just check` ثم `merge --ff-only`.

## ما تغيّر، ملفاً ملفاً
* `frontend/package.json` و`frontend/package-lock.json`: سكربت `test` (`vitest run`)، و`vitest` في devDependencies، و`chart.js` في dependencies.
* `justfile`: سطر `npm run test` في `check-web`.
* `scripts/approved-deps.txt`: سطر `npm vitest`.
* `frontend/tsconfig.json`: إضافة `ES2023.Intl` إلى `lib`، حتى يقبل `Intl.NumberFormat.format` نصاً رقمياً فينسّق العدد الكبير من أرقامه دون تقريب.
* `frontend/src/api/types.ts` (إضافة): `Cell` و`QueryResult` و`VisualConfig` و`ChartType`، مطابقة لـ`bi-store` وللقسم 7-3.
* `frontend/src/i18n/ar.json` (إضافة): `value.null` و`result.empty` و`chart.*` و`kpi.*` و`table.*`.
* `frontend/src/styles/tokens.css` (إضافة): كتلة `@theme static` فيها ستة ألوان للسلاسل، وألوان المحور والشبكة وحدّ القطاع.
* `charts/format.ts`: `toNumber` و`formatNumber` و`formatPercent` و`formatCell`.
* `charts/chartData.ts`: تحويل `QueryResult` و`VisualConfig` إلى تسميات وسلاسل، أو مشكلة مسمّاة.
* `charts/chartConfig.ts`: من البيانات إلى إعداد Chart.js (الألوان، والاتجاه، والتعبئة)، والسمة تُمرَّر إليه فيبقى بلا DOM.
* `charts/kpi.ts`: حساب KPI ونسبة التغير.
* `charts/problem.ts`: نوع `ChartProblem` ومفتاح رسالة كل حالة.
* `charts/register.ts`: تسجيل أجزاء Chart.js المستعملة فقط.
* `charts/theme.ts`: قراءة الألوان من `tokens.css` واتجاه الصفحة عبر `getComputedStyle`.
* `charts/ChartCanvas.tsx`: المكوّن الوحيد الذي يملك نسخة Chart.js: ينشئها، ويحدّثها في مكانها، ويتلفها.
* `charts/ResultChart.tsx`: الرسوم الأربعة، أو سبب تعذّر الرسم.
* `charts/ChartProblemView.tsx`: `EmptyState` للنتيجة الفارغة، ورسالة خطأ مترجمة لغيرها.
* `charts/KpiCard.tsx`: بطاقة KPI، فيها السهم واللون والنسبة.
* `components/DataTable.tsx`: جدول يرسم الصفوف الظاهرة فقط، و`NULL` بعلامة مميزة، وفي أسفله عدد الصفوف وتنبيه القطع.
* `components/DataTableWindow.ts`: دالة صافية تحسب نطاق الصفوف الظاهرة.
* الاختبارات: `format.test.ts` و`chartData.test.ts` و`chartConfig.test.ts` و`kpi.test.ts` و`DataTableWindow.test.ts` (37 اختباراً).

(`charts/` اختصار لـ`frontend/src/features/dashboards/charts/`، و`components/` لـ`frontend/src/components/`.)

## نتيجة الفحوص (البند د)
شُغّل `just check` كاملاً بـ`CARGO_PROFILE_DEV_DEBUG=0` في الـworktree، **مع نسخة `session.ts` غير المتتبَّعة**، وخرج بالرمز 0:
* `check-rules` (والاختبار الذاتي): نجح.
* `cargo fmt --all -- --check`: نجح.
* `cargo clippy --workspace --all-targets -- -D warnings`: نجح.
* `cargo test --workspace`: نجح.
* `npm run typecheck`: نجح.
* `npm run lint`: نجح، بلا أي تعطيل لقاعدة.
* `npm run test`: نجح، 37 اختباراً في 5 ملفات.
* `npm run build`: نجح.

**بدون** `session.ts` يفشل `npm run build` بالرمز 1، بسبب العائق أعلاه لا بسبب هذا المسار.

`just mem` لم يُشغَّل: المسار لا يمس مسار الاستعلام في الخادم.

## حجم الواجهة (gzip)
| | JS | CSS |
| --- | --- | --- |
| قبل المسار (`main` مع `session.ts`) | 96.36 kB | 2.51 kB |
| بعد المسار (المكونات غير مستعملة في شاشة) | 96.66 kB | 3.02 kB |
| بعد المسار مع استعمال المكونات الثلاثة | 169.00 kB | 3.02 kB |

* زيادة JS الحالية (0.3 kB) هي نصوص `ar.json` الجديدة، لأن الملف يُحزم كاملاً. زيادة CSS سببها الألوان الجديدة، والأصناف التي يجدها Tailwind في ملفات المكونات حتى قبل استيرادها.
* **طريقة قياس أثر Chart.js:** أضفت مؤقتاً إلى `main.tsx` استيراد المكونات و`console.info` يذكرها حتى لا يحذفها الـtree-shaking، ثم شغّلت `npm run build`، ثم أعدت `main.tsx` بـ`git checkout`. كررت ذلك لكل حالة:
  * المكونات الثلاثة: +72.3 kB (الـJS الخام 514.76 kB).
  * `register.ts` وحده: +69.6 kB.
  * `chart.js/auto` (كل Chart.js): +73.8 kB.
* الخلاصة: التسجيل الانتقائي يوفّر نحو 4 kB فقط، لأن نواة Chart.js هي معظم الحجم. والحزمة بعد الاستعمال تتجاوز حد التحذير في Vite (500 kB خام). **توصية لمسار `web-dashboards`:** تحميل صفحة اللوحة بـ`React.lazy` حتى لا يُحمَّل Chart.js في بقية الشاشات.

## قرارات وافتراضات
1. **`@tanstack/react-virtual` غير مستعمل.** ESLint (`react-hooks/incompatible-library` من `eslint-plugin-react-hooks` 7) يحذّر من `useVirtualizer` بأي استعمال. التوجيه `'use no memo'` لم يُسكت التحذير، وتعطيل القاعدة ممنوع (و-9). لذلك كتبت `DataTableWindow.ts`: دالة صافية من 15 سطراً تحسب النطاق، ولها 7 اختبارات. كل الصفوف بارتفاع واحد (الخلايا لا تلتف)، فالحساب جمع وقسمة فقط. ارتفاع الصف يُقاس من صف الرأس عند التمرير. إن أراد المدير المكتبة، فالطريق تعديل `eslint.config.js` بقرار صريح.
2. **`@tanstack/react-table` غير مستعمل:** لم يُطلب فرز ولا تصفية ولا تغيير عرض الأعمدة، فالمكتبة ستكون طبقة بلا وظيفة (أ-1).
3. **الأرقام بـ`en-US`:** أرقام لاتينية بفواصل `,` كما تكتبها الخطة ("5,000"). اللغة `ar` مع الأرقام اللاتينية تضيف علامات اتجاه خفية حول الإشارات، فالعناصر التي تعرض رقماً تضع `dir="ltr"` بدلاً منها.
4. **`x` فارغ أو `y` بلا أعمدة:** رسالة "اختر عمود المحور الأفقي…"، ولا يُختار عمود تلقائياً.
5. **الدائري مع أكثر من عمود قيمة:** رسالة خطأ، لا تجاهل صامت للأعمدة الزائدة.
6. **قيمة `NULL` في الدائري تصير قطاعاً حجمه صفر،** ويبقى اسمه في المفتاح. في الخطي والأعمدة تصير فجوة.
7. **KPI يقرأ الصف الأول.** العمودان يجب أن يكون اسماهما `current_value` و`previous_value` بالضبط وبأي ترتيب. أي شكل آخر رسالة `kpi.columns`. وتُحسب النسبة على القيمة المطلقة للسابق، فالارتفاع من -100 إلى -50 يظهر موجباً.
8. **الجدول يعرض القيم كما وصلت** (بلا تجميع أرقام)، حتى تُقرأ المعرّفات والرموز كما خُزّنت. عدد الصفوف وتنبيه `truncated` في أسفله.
9. **`tabular-nums`** في KPI والجدول. الـcanvas لا يدعم `font-variant-numeric`، فأرقام محاور الرسوم بخط النظام العادي.
10. **`@theme static` في `tokens.css`:** Tailwind 4 يحذف متغيرات السمة التي لا يستعملها صنف (`--color-positive` مثلاً لم يكن في CSS المبني). ألوان الرسوم تُقرأ من JavaScript لا من أصناف، فلولا `static` لاختفت.
11. **`components/DataTable.tsx` يستورد `formatNumber` من `features/dashboards/charts/format.ts`،** أي أن `components` يعتمد على `features`. نقل `format.ts` إلى مكان مشترك خارج حدود المسار، فتركته.

## ما لم يُتحقق منه
* **لم يُفتح شيء في متصفح:** إضافة Chrome لم تكن متصلة. مسار الرسم الفعلي لم يُرَ: إنشاء Chart.js وتحديثه وإتلافه، والمحور في `rtl`، وألوان `getComputedStyle`، وتمرير الجدول. الذي تحقق: الأنواع وESLint والدوال الصافية فقط. أول شاشة تستعمل المكونات (`web-dashboards`) يجب أن تتحقق منها بصرياً.

## أسئلة مفتوحة للمدير
1. هل يُقبل الجدول بلا `react-virtual` (القرار 1)، أم تُعدَّل قاعدة ESLint لتسمح بالمكتبة؟
2. هل يُنقل `format.ts` إلى مكان مشترك (مثل `src/format.ts`) في مسار لاحق؟
