# تقرير شاشات 2.20

الفرع `track/screens-213`، وفيه `track/pages-213` و`track/server-213` والمظهر الجديد وصفحة إنشاء السؤال. الاسم القديم 2.13 باقٍ في أسماء الفروع وحدها. العقد في [ملف المسار](../tracks/screens-213.md).

## ما تغيّر

- **الرسم المقسّم والتكديس والهدف** (`features/dashboards/charts/`): `splitData.ts` و`stack.ts` و`goalLine.ts` جديدة، ومعها `chartData.ts` و`chartConfig.ts` و`comboConfig.ts` و`plotWords.ts` و`palette.ts` و`tooltip.ts` و`ChartTooltip.tsx` و`ChartLegend.tsx` و`problem.ts`.
- **المحرر** (`features/editor/`): `plotSettings.ts` و`PlotOptions.tsx` جديدان. و`typeConfig.ts` و`previewInput.ts` يحفظان ما يقبله الخادم، و`RowsSourcePanel.tsx` و`ClickGroup.tsx` يذكران العمود الثاني.
- **النقر على جزء:** `drill.ts` و`drillContext.ts` و`DrillProvider.tsx` و`MarkMenu.tsx` و`charts/chartDrill.ts` و`charts/CanvasMarks.tsx` و`charts/chartMarks.ts` (جديد). وصفحة الصفوف: `rowsLink.ts` و`rowsText.ts` و`useRows.ts` و`exportCsv.ts` و`rows/*`.
- **ترتيب الجدول:** `components/SortedTable.tsx` و`tableSort.ts`، في البطاقة وفي صفحة السؤال.
- **النسخ والتحديث التلقائي وملء الشاشة وكلمة المرور:** `features/browse/copy.ts` و`CopyDialog.tsx`، و`features/dashboards/autoRefresh.ts` و`fullBoard.ts` و`DisplayMenu.tsx` و`FullBoardLine.tsx`، و`features/auth/ownPassword.ts` و`OwnPasswordDialog.tsx`.
- **PDF:** `features/export/pdf/plots.ts` يكتب كم قيمة لم تُرسم.

## ما اختلف عن ملف المسار

- **السلاسل بترتيب قيمها لا بترتيب مجموعها.** تُختار الأكبر، ثم تقف بترتيبها الطبيعي، فلا يتغير لون القيمة حين يغيّر الفلتر أرقامها.
- **الأرقام على المحور تصاعدية** كالتواريخ.
- **أُجّل:** كتابة القيم داخل الأجزاء المكدسة، واقتراح المنشئ رسمًا مقسّمًا. كلاهما في [الخارطة](../next.md).
- **فلترة اللوحة بالسلسلة تفتح القائمة دائمًا**، ولو كانت الفعل الوحيد، لأن الجزء قد يكون رفيعًا.

