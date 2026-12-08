# تقرير مسار web-pie-total

## ما تغيّر
* `frontend/src/features/dashboards/charts/pieSum.ts` و`pieSum.test.ts`: دالة مجموع الشرائح المرسومة (NULL لا يُحسب، والنص الرقمي يُحسب كما يرسمه الرسم) مع اختبارها.
* `frontend/src/features/dashboards/charts/PieTotal.tsx` و`PieTotal.test.tsx`: المجموع كنص HTML في وسط الحلقة، بتنسيق `formatFixed` ورمز الريال للمبالغ، وتحته "الإجمالي"، ويُخفى في بطاقة أضيق من 240px بالاستعلام الحاوي الموجود (لا مراقب حجم جديد).
* `frontend/src/features/dashboards/charts/chartConfig.ts` و`chartConfig.test.ts`: `cutout` بنسبة 62%، وإضافة صغيرة (`ringMiddle`) تكتب مركز الحلقة وقطر فتحتها كمتغيرات CSS لأن الأسطورة تزيح مركز الرسم عن مركز اللوحة.
* `frontend/src/features/dashboards/charts/ResultChart.tsx`: حساب المجموع مع بيانات الرسم داخل `useMemo` الموجود، وعرض `PieTotal` فوق اللوحة. المعاينة في المحرر تستعمل المكوّن نفسه فتعرض الشيء نفسه.
* `frontend/src/i18n/ar.json`: مفتاح `chart.pie_total`.
* `DESIGN.md` و`docs/design/charts.md`: سطور عن الحلقة ومجموعها.

## الفحوص
* `npm run typecheck`، `npm run lint`، `vitest` (828 اختباراً): نجحت.
* `npm run build`: نجح. الحزمة الأولى (`index-*.js`) قبل: 482,396 بايت (146,025 gzip)، بعد: 482,433 بايت (146,038 gzip).
* `just check` الكامل (fmt وclippy وcargo test وtypecheck وlint وbuild) بعد `git merge main` (كان محدّثاً): نجح، رمز الخروج 0. بُني Rust في المجلد المشترك بعد `cargo clean` للحزم الأربع.
* اللقطتان (داكن 1440 و390): لم تُنفَّذا في هذه الجلسة؛ لم يُعدّ خادم وقاعدة اختبار.

## افتراضات وأسئلة مفتوحة
* حد الإخفاء 240px هو حد البطاقات الموجود في الواجهة (`@max-[240px]`)، وليس قياساً للفتحة نفسها.
* الإضافة `ringMiddle` مسجلة مع الإعداد عند إنشاء الرسم ولا تتغير مع البيانات، فلا يلزم تحديثها.
