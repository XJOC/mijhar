# تقرير الإغلاق: web-leftovers

## الخلاصة
أكمل المسار ما تركته مسارات `web-chart-types` و`web-tabs` و`web-filter-values` لأن ملفاتها كانت خارج حدودها. لم يتغير الخادم ولا العقد ولا `styles/tokens.css`، ولا حزمة جديدة. التشغيل الأول انقطع قبل أن يُكتب أي كود، وبقيت منه اختبارات شريحة 1 غير ملتزم بها، فأبقيتها لأنها سليمة (مع تصحيح ثلاثة أعداد في `CardStates.test.tsx` وفق ما بُني فعلاً).

## الـcommits
1. `feat(web/cards)`: خانات الجوال، وهياكل التحميل بحسب النوع، والحالات القصيرة، وفترة المؤشر في الرأس.
2. `refactor(web)`: الأيقونات في `components/icons.tsx` وحده، و`useRowUnit` واحد.
3. `feat(web/tabs)`: هيكل تحميل اللوحة بشريط التبويبات، وبطاقة النص في الجوال بطول نصها.
4. `feat(web/filters)`: طلب القائمة عند فتح اللوحة لفلتر له قيمة في الرابط.
5. `feat(web/editor)`: منصة محرر الفلاتر وزر أساسي واحد وإعادة استعمال `RunButton` و`Segmented` و`SqlEditor`.
6. `docs(design)`: تحديث `DESIGN.md` وحذف قسم القواعد من `charts.md`.
(ومعها دمج `main` بعد أن دمج `web-auto-axes`، بلا تعارض.)

## ما تغيّر (ملفاً ملفاً)
* `dashboards/grid.ts`: `spanClass` للمؤشر والتقدم والعدّاد (عمود من اثنين في الجوال)، و`rowSpanClass(height, kind)` (القمع صفان، وبطاقة النص بطول نصها)، و`boardClass(layout, {fitText})`.
* `dashboards/cardKind.ts`: `isKpiLike` و`isCompactCard` (مصدر واحد للرأس المضغوط وقواعد المؤشر).
* `dashboards/headerPeriod.ts` (جديد): فترة المؤشر بسلسلة نصاً خافتاً.
* `dashboards/CardStates.tsx` و`WidgetCard.tsx` و`WidgetHeader.tsx`: الهيكل بحسب النوع وارتفاع البطاقة، والحالة الفارغة والخطأ بجملة وزر واحد في خلية صف واحد، والرأس المضغوط للتقدم والعدّاد والأعمدة الأفقية، والفترة تختفي تحت 240px.
* `dashboards/charts/ChartSkeleton.tsx`: `skeletonShape(kind, rows)` يشاركها `CardSkeleton` (لا نسخة ثانية).
* `dashboards/DashboardSkeleton.tsx` (جديد) مع `DashboardScreen.tsx` و`DashboardPage.tsx`: هيكل اللوحة بشريط تبويباته.
* `dashboards/TabBoard.tsx` و`TextCards.tsx`: بطاقة النص بلا تمرير داخلي في الجوال.
* `components/icons.tsx`: أضيفت أيقونات `check` و`info` و`search` و`warn` و`kpi` و`line` و`bars` و`text` و`heading` وأدوات النص. حُذف `glyphs.tsx` و`ValueGlyph.tsx`، وحُوِّل مستعملوهما (8 ملفات) إلى `Icon`. ملاحظة: `table` و`link` كانا في الاثنين فبقي تعريف `icons.tsx` (شكل `table` أبسط قليلاً).
* `editor/PreviewBoard.tsx`: يستعمل `useRowUnit.ts`.
* `dashboards/useFilterValues.ts` و`ValueListFilter.tsx`: `wantsValues(open, applied)`: القائمة تُطلب عند الفتح أو حين في الرابط قيمة، بمفتاح الكاش نفسه.
* `components/form.tsx`: `Form` يقبل `primary`. `editor/RunButton.tsx` (نص الفعل و`disabled`)، `Segmented.tsx` (عام بالنوع)، `SqlEditor.tsx` (`compact` بارتفاع 132px)، `usePreview.ts` (`reset`).
* `editor/FiltersSection.tsx` و`FilterWorkbench.tsx` و`FilterList.tsx` و`useFilterDrafts.ts` (جديدة) و`FilterRow.tsx` و`ValuesSource.tsx` و`ValuesQueryEditor.tsx`: القائمة والنموذج والمعاينة، والنوع والاختيار بأزرار مقسّمة، وزر المعاينة هو الأساسي حين لم تجرِ معاينة أو تغيّر الـSQL أو فشلت، وإلا فـ"حفظ الفلاتر" حين توجد تغييرات.
* `i18n/ar.json`: مفاتيح جديدة فقط (`widget.empty_filtered_short` و`filters.choice*` وغيرها).
* `DESIGN.md`: سطر "لم يُبنَ" عن منصة الفلاتر صار وصفاً لما بُني. `docs/design/charts.md`: حُذف قسم Rules for DESIGN.md.
* الاختبارات: `grid.test.ts` و`cardKind.test.ts` و`headerPeriod.test.ts` و`CardStates.test.tsx` و`WidgetHeader.test.tsx` و`DashboardSkeleton.test.tsx` و`valueRequests.test.ts` و`FiltersSection.test.ts`، وتعديل ملحق `reset` في ثلاثة مجسّات `Preview` (`PreviewCard.test.tsx` و`ValuesPreview.test.tsx` و`ValuesQueryEditor.test.tsx`).

## الاختبار الفاشل أولاً
اختبارات الشريحة 1 كُتبت قبل أي كود وتستورد دوالاً لم تكن موجودة (`isKpiLike` و`headerPeriod` والوسيط الثاني لـ`rowSpanClass`)، فكانت تفشل بخطأ استيراد، ولم أنسخ خرج ذلك التشغيل لأنه جرى في التشغيل المقطوع. في الشرائح 2 و3 كتبت الاختبار مع الكود في الخطوة نفسها (لم أشغّل الاختبار على الكود القديم). أقرّ بهذا ولا أدّعي غيره.

## نتيجة الفحوص
* `just check` كاملاً بعد دمج `main` الأخير: نجح (الخرج 0).
* `npm run typecheck` و`npm run lint` و`vitest` (821 اختباراً) و`npm run build`: نجحت.
* كاشف Impeccable على `frontend/src`: `[]`.

## حجم الحزمة الأولى (`index-*.js`)
| | JS | gzip |
| --- | --- | --- |
| `main` بعد دمج `web-auto-axes` (قبل المسار) | 475.29 kB | 144.95 |
| بعد المسار | 482.39 kB | 147.43 |
المسار كبّرها 7.1 kB (2.5 gzip). **لم تبقَ بلا زيادة.** السبب الأكبر: نقل الأيقونات إلى `icons.tsx` (كانت في حزمة `glyphs` الكسولة 3.65 kB، فصارت في الحزمة الأولى)، ثم هيكل اللوحة ومفاتيح `ar.json`. هذا ثمن "الأيقونات في ملف واحد" الذي طلبه المسار.

## عدد طلبات القائمة عند فتح لوحة فيها فلتران لهما استعلام (قياس على الخادم الحقيقي، نسخة الإنتاج)
* بلا قيمة في الرابط: **0**.
* بقيمة واحدة (`?city=2`): **1** (`/dashboards/1/filters/city/values`)، وفتح الفلتر بعدها: **0** إضافية.
* في وضع التطوير يظهر طلبان بسبب `StrictMode` (الأول يُلغى)، والعدّ أعلاه من نسخة الإنتاج.

## التحقق البصري
جرى: MySQL باسم `mijhar-leftovers-db` على 33391، والخادم (`--features dev-login`، نسخة بملف خاص) على 8143، والواجهة (`vite preview`) على 5201. الداكن، بعد `document.fonts.ready`، حجم الشاشة. الصور في `docs/reports/web-leftovers/`: `board-1440x900.png` و`board-390x844.png` (لوحة بتبويبات فيها الأنواع الخمسة: مؤشر بسلسلة، وتقدم، وعدّاد، وأعمدة أفقية، وقمع، ومركّب) و`board-notes-390x844.png` و`loading-1440x900.png` و`filter-chosen-label-1440x900.png` (الرقاقة تعرض "جدة" لا المعرّف) و`editor-source-1440x900.png`. أُوقف الخادمان وحُذفت الحاوية والشبكة.
لم تُلتقط: لقطة 390 للمحرر، ولقطة التحميل بالجوال، والوضع الفاتح.

## بنود التقارير الثلاثة
* web-chart-types: خانات الجوال (`grid.ts`) تم. هيكل التحميل بحسب النوع تم. الحالة الفارغة والخطأ القصيرتان تم. الرأس المضغوط للتقدم والعدّاد والأعمدة الأفقية تم (ويظهر وقت التنفيذ في ذيل التقدم والعدّاد). فترة المؤشر تم. حذف قسم القواعد من `charts.md` تم. تعديل تأكيد `previewInput.test.ts`: لا يخصني.
* web-tabs: هيكل اللوحة بتبويبات تم (بأربعة أسماء ثابتة تقريبية لأن التبويبات مجهولة قبل وصول اللوحة). بطاقة النص في الجوال تم. `useRowUnit` تم. الأيقونات تم. **لم يُبنَ** بحسب ملف المسار: منتقي التبويب داخل محرر البطاقة، وترتيب `arrange` بالسحب، وسطر "آخر تحديث" في شريط الفلاتر.
* web-filter-values: تسمية القيمة المختارة بلا فتح القائمة تم. إعادة استعمال `RunButton` و`Segmented` و`SqlEditor` تم. المنصة بثلاثة أعمدة تم جزئياً: العرض بحسب مساحة المنصة (صفحة الإدارة ضيقة نحو 1000px)، فيظهر عمودان والمعاينة تحت النموذج، وتصير ثلاثة أعمدة (260/340 ثم 300/420) إذا اتسعت. **لم يُبنَ:** شريط الحفظ اللاصق في الجوال، وملاحظة الحالة في الرأس (هي بجانب "إلغاء" تحت المنصة). علامة "ليست في القائمة" على الرقاقة قبل فتحها لم تُغيَّر عن سلوكها (تظهر بعد وصول القائمة، وهذا الآن عند فتح اللوحة).
* `DashboardScreen.tsx` لا يمرّر `dashboardId` إلى `FilterBar`: لم يُعالَج، يعمل بـ`useParams`.

## افتراضات وأسئلة مفتوحة
1. تبدّل `table` في الأيقونات المنقولة إلى الشكل الأبسط: مقبول؟
2. هيكل اللوحة لا يعرف عدد التبويبات ولا الفلاتر قبل الوصول، فيرسم اثنين وأربعة تبويبات تقريباً.
3. شريط الحفظ اللاصق على الجوال لم يُبنَ لأن `Form` المشترك لا يدعمه، وتوسيعه يمس كل نماذج الإدارة.
