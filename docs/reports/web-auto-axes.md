# تقرير مسار web-auto-axes: المحاور التلقائية (الخطة 2.18)

## الخلاصة
رسم يحتاج محاور ولا يحفظ محاوره يختارها المتصفح من أعمدة النتيجة بالقواعد الأربع في القسم 6 من `PROJECT_PLAN.md` (فقرة "المحاور التلقائية"، السطر 640). المحرر يعرض الاختيار بعلامة "تلقائي" ولا يحفظه إلا إن غيّره المدير. لم يتغير الخادم ولا البيانات المحفوظة.

الـcommits السابقة (`6552c67` و`bd7d86a`) كتبها تشغيل سابق قُطع؛ أكملتُ الشريحة الثالثة وأكملتُ الدمج والفحوص.

## ما تغيّر ملفاً ملفاً
- `frontend/src/features/dashboards/charts/axes.ts`: دالة الاختيار `resolveAxes`، و`isNumericColumn` مع حكم مخزّن لكل عمود، و`readsAxes`.
- `frontend/src/features/dashboards/charts/axes.test.ts`: اختبارات دالة الاختيار (الشريحة 1).
- `frontend/src/features/dashboards/charts/autoAxes.test.tsx`: اختبارات الرسوم بلا محاور وبمحاور محفوظة (الشريحة 2).
- `frontend/src/features/dashboards/charts/barLayout.ts`: القائمة الأفقية تُحسب على المحاور المختارة.
- `frontend/src/features/dashboards/charts/chartData.ts`: الرسوم كلها تمر بـ`resolveAxes`، ومنها الخط والأعمدة والمساحة والدائرة والأعمدة الأفقية والمركّب.
- `frontend/src/features/dashboards/charts/funnel.ts`: القمع يأخذ محوره من `resolveAxes`.
- `frontend/src/features/dashboards/charts/gauge.ts`: العدّاد يأخذ عمود القيمة من `resolveAxes`.
- `frontend/src/features/dashboards/charts/kpiSeries.ts`: المؤشر بسلسلة زمنية يأخذ محوريه من `resolveAxes`.
- `frontend/src/features/dashboards/charts/progress.ts`: شريط التقدم يأخذ عمود القيمة من `resolveAxes`.
- `frontend/src/features/dashboards/charts/chartData.test.ts` و`combo.test.ts` و`funnel.test.ts` و`gauge.test.ts` و`hbar.test.ts` و`kpiSeries.test.ts` و`progress.test.ts`: كانت تتوقع "لا محاور" عند غياب المحاور، فصارت تتوقع الاختيار، وبقيت الحالات التي لا يوجد فيها عمود رقمي تتوقع المشكلة نفسها.
- `frontend/src/features/editor/previewInput.ts`: `shownAxes` و`keepSaved` و`clearAxes`، ونُقلت إليه مقارنة الأعمدة من `axes.ts`.
- `frontend/src/features/editor/previewInput.test.ts`: اختبارات العرض والحفظ في الحالات الثلاث وإعادة الضبط.
- `frontend/src/features/editor/ColumnsGroup.tsx`: يعرض المحاور المختارة بعلامة "تلقائي"، ويعرض زر "إعادة المحاور إلى التلقائي" عند وجود محور محفوظ.
- `frontend/src/features/editor/typeColumns.test.tsx`: اختبارات العلامة وزر الإعادة.
- `frontend/src/i18n/ar.json`: مفتاحان فقط، `editor.auto_axis` و`editor.reset_axes`.
- `DESIGN.md`: جملة واحدة في وصف عمود "الأعمدة" من محرر البطاقة.

لم يُعدَّل `WidgetCard.tsx` ولا `CardStates.tsx` ولا `WidgetHeader.tsx` ولا `grid.ts` ولا `ChartSkeleton.tsx`، ولم يُضَف أي package، ولم يُلمس `crates/`.

## الشرائح والاختبار الفاشل أولاً
- **الشريحة 1 (دالة الاختيار):** الـcommit `6552c67`. لم أرَ مخرج الاختبار الفاشل لهذه الشريحة لأنها كُتبت في التشغيل السابق، فلا أنقله هنا.
- **الشريحة 2 (الرسوم):** الـcommit `bd7d86a`. الاختبار الفاشل نفسه غير متوفر للسبب نفسه.
- **الشريحة 3 (المحرر):** كتبتُ الاختبارات أولاً وشغّلتها قبل التنفيذ. المخرج:
  - `previewInput.test.ts`: 7 اختبارات فشلت، كلها بالخطأ `TypeError: shownAxes is not a function` (ومثلها لـ`keepSaved` و`clearAxes`).
  - `typeColumns.test.tsx`: فشل "an axis the pick filled is marked automatic, and only a saved axis gets the reset button" لأن العلامة لم تكن موجودة بعد.
  - بعد التنفيذ فشل اختبار واحد لخطأ في الاختبار نفسه: "إعادة المحاور إلى التلقائي" تحوي نص "تلقائي"، فصار الاختبار يبحث عن "(تلقائي)" بين قوسين. نُقِّح الاختبار، ولم يُخفَّف.
  - بعد التنفيذ: 244 اختباراً في `src/features/editor` تمر.

## نتائج الفحوص (البند د)
- `scripts/check-rules.sh --self-test` و`scripts/check-rules.sh`: نجحا.
- `cargo fmt --all -- --check`: نجح.
- `cargo clippy --workspace --all-targets -- -D warnings`: نجح.
- `cargo test --workspace`: نجح (لا اختبار فاشل في المخرج).
- `npm run typecheck`: نجح.
- `npm run lint`: نجح.
- `npm run test` (vitest): 84 ملفاً و790 اختباراً تمر، بعد 781 قبل الشريحة الثالثة.
- `npm run build`: نجح.
- `just check`: خرج بالرمز 0.
- كاشف Impeccable `.claude/skills/impeccable/scripts/impeccable detect --json frontend/src`: `[]` بلا نتائج، خرج 0.
- **لم يُشغَّل:** التحقق البصري على خادم حقيقي. بحسب تعليمات الجلسة لم أشغّل Docker ولا خادماً ولا متصفحاً ولا صوراً، ويُجرى ذلك بعد الدمج من الجلسة التي أطلقت المسار. لم يُلتقط أي صورة في `docs/reports/web-auto-axes/`.
- `cargo clean -p bi-engine -p bi-store -p bi-server -p metabase-import` نُفِّذ قبل أول `just check` في المجلد المشترك. لا `target/` في المسار، ولم تُنشأ حاويات Docker، ولم يُشغَّل خادم.

## حجم الحزمة الأولى (`index-*.js`)
- قبل المسار (main عند `440ef4c`): 475.18 kB، مضغوطة 144.92 kB.
- بعد المسار: 475.29 kB، مضغوطة 144.95 kB. الفرق نحو 110 بايت، وهو سلسلتا النص الجديدتان في `ar.json`.
- كود الاختيار نفسه يقع في الجزء المحمَّل عند الطلب `WidgetCard-*.js`: من 231.05 kB إلى 232.24 kB.

## الأداء
- حساب الحكم لكل عمود يُخزَّن في `WeakMap` مرتبط بالنتيجة نفسها، فيُمسح مع النتيجة ولا يحتاج حداً آخر. الفحص يتوقف عند أول خلية غير رقمية.
- المحرر يحسب الاختيار بـ`useMemo` على النتيجة والنوع والإعداد.

## افتراضات وأسئلة مفتوحة
1. **زر الإعادة يعيد المحورين معاً**، لا كل محور وحده كما في الوصف ("زر يعيد المحور"). اخترتُ زراً واحداً لأن الإعادة الفردية تحتاج زرين في كل منتقٍ. يحتاج قراراً.
2. **تغيير عمود في قائمة يحفظ القائمة كلها** كما يظهر في المحرر، بما فيها الأعمدة التي اختارها التلقائي في تلك القائمة. تغيير محور واحد لا يحفظ المحور الآخر.
3. **العلامة "تلقائي" تُضاف إلى اسم العمود** في كل المنتقيات، فيظهر العمود نفسه بالعلامة في قائمة المبالغ إن كان محوراً تلقائياً وعموداً للمبالغ معاً.
4. **مرجع السطور في المسار قديم**: السطور 669 إلى 677 من `PROJECT_PLAN.md` صارت فيها بنود `template.rs`، والفقرة الصحيحة في السطر 640. استعملتُ الفقرة الصحيحة ولم أغيّر العقد.
5. زر الإعادة يظهر للبطاقات التي تقرأ محاور ولها محور محفوظ، ولا يظهر للجدول ولا لمؤشر بقيمة واحدة.
6. لم يُختبر الاختيار على بيانات حقيقية من قاعدة المشروع. الاختبارات تستعمل نتائج مصغّرة.
