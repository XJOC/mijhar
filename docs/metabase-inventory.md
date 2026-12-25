# جرد ميزات Metabase وموقف مجهر منها

٢٤ ديسمبر ٢٠٢٦، توثيق Metabase «latest» (يعلن الإصدار 65، وآخر منشور 66.3)، 130 صفًا: مكتملة 27، مكتملة ضمن نطاق محدد 27، جزئية 22، غير منفذة 47، غير مستهدفة 7.

**كيف تقرأ الجرد.** عمود الدفع: «مجانية» تعني أن صفحة الأسعار أو التوثيق تضعها في الإصدار المفتوح. «مجانية*» استنتاج: صفحة الميزة لا تسمها مدفوعة وصفحة الأسعار لا تذكرها ضمن المدفوع. «مدفوعة» تعني Pro أو Enterprise. صفحة الأسعار: https://www.metabase.com/pricing/ . حكم مجهر من قراءة شيفرة الإصدار 2.12.0 ووثائقه، دون تشغيل التطبيق أو الاختبارات. ما وُسم «غير منفذة» استند إلى بحث نصي ذُكرت كلماته. صفحات Metabase قُرئت بأداة تلخّص المحتوى، فما فيها ملخص لا نص حرفي. الأعداد تصف هذا الجرد وحده وليست نسبة تغطية لكل Metabase. صُحّح في ٢٥ ديسمبر ٢٠٢٦ صف الخطوط والأعمدة من «مكتملة» إلى «جزئية».

لم يشمل الجرد: خدمات Metabase Cloud، وواجهته البرمجية، ودليل المطورين.

## الأسئلة والمنشئ

| الميزة | المجانية أم المدفوعة | حالة مجهر | الدليل في مجهر | صفحة Metabase | ما ينقص بالضبط |
| --- | --- | --- | --- | --- | --- |
| منشئ الأسئلة المرئي واقتراح نوع الرسم (Query builder) | مجانية | مكتملة ضمن نطاق محدد | `frontend/src/features/builder/QuestionPanel.tsx` | https://www.metabase.com/docs/latest/questions/query-builder/editor.md | لقواعد MySQL وMariaDB وحدها وPostgreSQL وSQLite تبدأ بـSQL؛ والقارئ لا يبدّل نوع الرسم |
| الربط بين الجداول (Joins) | مجانية* | جزئية | `frontend/src/features/builder/JoinPanels.tsx` | https://www.metabase.com/docs/latest/questions/query-builder/join.md | داخلي وأيسر وأيمن. ينقص Full outer (غير مدعوم في MySQL أصلًا) وشروط ربط متعددة أو بعبارة مخصصة |
| التصفية في المنشئ وبعد التلخيص (Filter) | مجانية* | مكتملة | `frontend/src/features/builder/ConditionPanel.tsx` | https://www.metabase.com/docs/latest/questions/query-builder/filters.md | لا شيء جوهري؛ التصفية بعد التلخيص بزر المتابعة من النتيجة |
| التلخيص والتجميع والمجموع التراكمي (Summarize, Cumulative) | مجانية | مكتملة | `crates/bi-store/src/builder/mod.rs` | https://www.metabase.com/docs/latest/questions/query-builder/summarizing-and-grouping.md | لا شيء |
| تجميع الأرقام في فئات ومدرج تكراري (Binning, Histogram) | مجانية* | مكتملة ضمن نطاق محدد | `frontend/src/features/builder/BreakdownPanel.tsx` | https://www.metabase.com/docs/latest/questions/query-builder/summarizing-and-grouping.md | عرض فئة ثابت لتجميع واحد؛ لا تقسيم تلقائي ولا نوع رسم مدرج |
| التجميع الزمني عند التأليف (day, week, month, quarter, year) | مجانية* | مكتملة ضمن نطاق محدد | `frontend/src/features/builder/BreakdownPanel.tsx` | https://www.metabase.com/docs/latest/questions/query-builder/summarizing-and-grouping.md | لا ساعة ولا دقيقة ولا «يوم من الأسبوع» |
| أعمدة محسوبة وصيغ مخصصة (Custom expressions) | مجانية* | جزئية | `frontend/src/features/builder/ComputedPanel.tsx` | https://www.metabase.com/docs/latest/questions/query-builder/expressions.md | عمود محسوب بتعبير SQL من صف واحد يكتبه صاحب صلاحية SQL. لا دوال بأسلوب الجداول، ولا صيغة في التلخيص أو التصفية. لغة وسيطة غير SQL ممنوعة بالخطة |
| الفرز وحد الصفوف ومعاينة الخطوات وعرض SQL | مجانية* | مكتملة | `frontend/src/features/builder/OrderPanels.tsx` | https://www.metabase.com/docs/latest/questions/query-builder/editor.md | لا شيء |
| البناء على نتيجة سؤال محفوظ (Saved question as data source) | مجانية* | جزئية | `frontend/src/features/builder/stages.ts` | https://www.metabase.com/docs/latest/questions/query-builder/editor.md | المتابعة داخل السؤال نفسه فقط. لا يُختار سؤال محفوظ مصدرًا إلا عبر النماذج المعتمدة |
| محرر SQL مع معاينة | مجانية | مكتملة | `frontend/src/features/editor/SqlEditor.tsx` | https://www.metabase.com/docs/latest/questions/native-editor/writing-sql.md | لا شيء؛ القراءة فقط بحكم الخطة |
| الإكمال التلقائي وتنسيق SQL وتشغيل الجزء المحدد | مجانية* | جزئية | `frontend/src/features/editor/completion.ts` | https://www.metabase.com/docs/latest/questions/native-editor/writing-sql.md | الإكمال موجود. بحثت عن format SQL وrun selection ولم أجدهما (الصفحة لا تذكر الإكمال) |
| متغيرات SQL وأجزاء اختيارية (SQL parameters) | مجانية* | مكتملة ضمن نطاق محدد | `crates/bi-engine/src/template.rs` | https://www.metabase.com/docs/latest/questions/native-editor/sql-parameters.md | نص ورقم وتاريخ بصيغة `[[ ]]`؛ لا Field filter ولا متغير تجميع زمني أو جدول |
| مقاطع SQL محفوظة (Snippets) | أساسها مجاني وزيادتها مدفوعة | غير منفذة | بحثت عن snippet في `frontend/src` و`crates` ولم أجده | https://www.metabase.com/docs/latest/questions/native-editor/snippets.md | كل الميزة (مجلداتها وصلاحياتها مدفوعة) |
| الإشارة إلى سؤال محفوظ داخل SQL | لم تحدده المصادر | غير منفذة | `crates/bi-engine/src/template.rs`؛ بحثت عن متغير يشير إلى سؤال في محلل القالب ولم أجده | https://www.metabase.com/docs/latest/questions/native-editor/referencing-saved-questions-in-queries.md | القالب يعرف أسماء الفلاتر فقط |
| الأسئلة المحفوظة وإضافتها إلى أكثر من لوحة (Questions) | مجانية | مكتملة | `crates/bi-server/src/routes/questions.rs` | https://www.metabase.com/docs/latest/questions/start.md | لا شيء |
| نسخ سؤال (Duplicate question) | لم تحدده المصادر | غير منفذة | بحثت عن duplicate وcopy في `frontend/src/features/questions` ومسارات الخادم | https://www.metabase.com/docs/latest/questions/start.md | لا زر نسخ. الصفحة المقروءة لا تذكر النسخ أيضًا، فوجودها في Metabase غير موثق هنا |
| نسخ النتائج وتنزيلها (Export CSV, XLSX, JSON) | مجانية | مكتملة | `frontend/src/features/results/useResultTools.tsx` | https://www.metabase.com/docs/latest/questions/exporting-results.md | لا شيء |
| تنزيل الرسم صورة (PNG) | مجانية | غير منفذة | `frontend/src/features/export/pdf/plots.ts` (صور للـPDF فقط)؛ بحثت عن png وtoDataURL ولم أجده | https://www.metabase.com/docs/latest/questions/exporting-results.md | لا زر PNG للمستخدم |

## الرسوم

| الميزة | المجانية أم المدفوعة | حالة مجهر | الدليل في مجهر | صفحة Metabase | ما ينقص بالضبط |
| --- | --- | --- | --- | --- | --- |
| الجدول (Table) | مجانية | مكتملة | `frontend/src/features/dashboards/MarkTable.tsx` | https://www.metabase.com/docs/latest/questions/visualizations/table.md | لا شيء |
| إخفاء أعمدة الجدول وتسميتها وعرضها وأسماء قيمها | مجانية* | جزئية | `frontend/src/features/editor/TableDisplay.tsx` | https://www.metabase.com/docs/latest/questions/visualizations/table.md | لا إعادة ترتيب بالسحب ولا تنسيق لكل عمود |
| فرز القارئ للجدول داخل البطاقة | مجانية* | غير منفذة | `frontend/src/features/dashboards/MarkTable.tsx` (يعرض DataTable بلا onSort)؛ بحثت عن onSort في بطاقات اللوحة ولم أجده | https://www.metabase.com/docs/latest/questions/visualizations/table.md | الفرز بالنقر على رأس العمود في بطاقة الجدول. (صفحة Metabase المقروءة لم تذكره صراحة) |
| التنسيق الشرطي والخريطة الحرارية (Conditional formatting, Heatmap) | مجانية | غير منفذة | بحثت عن conditional format وcolor rule في `frontend/src` و`crates` ولم أجده | https://www.metabase.com/docs/latest/questions/visualizations/table.md | ألوان للخلايا أو الصفوف بقواعد أو تدرّج؛ تلوين الخلايا حسب القيمة |
| تثبيت أعمدة وترقيم الصفوف والأشرطة المصغرة | مجانية* | غير منفذة | `frontend/src/components/DataTable.tsx` (رأس ثابت فقط)؛ بحثت عن freeze وsticky وrow index ولم أجده | https://www.metabase.com/docs/latest/questions/visualizations/table.md | تثبيت الأعمدة ورقم الصف وmini bar |
| رقم مفرد وتقدم نحو هدف (Number, Progress) | مجانية | مكتملة | `frontend/src/features/dashboards/charts/KpiCard.tsx` | https://www.metabase.com/docs/latest/questions/visualizations/numbers.md | لا شيء |
| تنسيق الأرقام والتواريخ والعملة (Formatting) | مجانية* | جزئية | `frontend/src/features/dashboards/charts/format.ts` | https://www.metabase.com/docs/latest/questions/visualizations/numbers.md | فاصل آلاف ورمز ريال فقط؛ لا خانات عشرية مختارة ولا نسبة ولا بادئة ولا إعداد على مستوى المؤسسة |
| الاتجاه والمقارنة بالفترة السابقة (Trend) | مجانية | مكتملة ضمن نطاق محدد | `frontend/src/features/dashboards/charts/PeriodComparison.tsx` | https://www.metabase.com/docs/latest/questions/visualizations/trend.md | مقارنة واحدة لمجموع يومي على DATE في MySQL وMariaDB؛ Metabase يقبل حتى ثلاث |
| العدّاد والألوان الشرطية للرقم (Gauge, Conditional colors) | مجانية | جزئية | `frontend/src/features/dashboards/charts/GaugeCard.tsx` | https://www.metabase.com/docs/latest/questions/visualizations/visualizing-results.md | الألوان النطاقية في العدّاد فقط؛ لا ألوان شرطية لبطاقة الرقم |
| خطوط وأعمدة ومساحة وأعمدة أفقية (Line, Bar, Area, Row) | مجانية | جزئية | `frontend/src/features/dashboards/charts/chartData.ts` (سلسلة لكل عمود رقم) | https://www.metabase.com/docs/latest/questions/visualizations/line-bar-and-area-charts.md | لا سلسلة لكل قيمة في عمود ثانٍ، مثل المبيعات حسب اليوم لكل حالة؛ البديل اليوم جدول محوري |
| رسم مركّب ومحور ثانٍ (Combo, split y-axis) | مجانية* | مكتملة ضمن نطاق محدد | `frontend/src/features/dashboards/charts/ComboChart.tsx` | https://www.metabase.com/docs/latest/questions/visualizations/line-bar-and-area-charts.md | حتى خمس سلاسل؛ لا لوحات منفصلة لكل سلسلة |
| التكديس و100% (Stacking) | مجانية* | غير منفذة | `frontend/src/features/dashboards/charts/chartConfig.ts` (بحثت عن stacked ولم أجد تكديسًا للرسم) | https://www.metabase.com/docs/latest/questions/visualizations/line-bar-and-area-charts.md | أعمدة ومساحات مكدسة ونسب |
| خط الهدف (Goal line) | مجانية* | غير منفذة | بحثت عن goal line وgoalLine في `frontend/src` و`crates` ولم أجده | https://www.metabase.com/docs/latest/questions/visualizations/line-bar-and-area-charts.md | خط مرجعي على الرسم. الهدف موجود لبطاقة التقدم فقط |
| خط الاتجاه الإحصائي (Trend line) | مجانية* | غير منفذة | بحثت عن regression وtrendline في `frontend/src` و`crates` ولم أجده؛ `frontend/src/features/dashboards/charts/TrendLine.tsx` خط مصغر للقيم لا انحدار | https://www.metabase.com/docs/latest/questions/visualizations/line-bar-and-area-charts.md | خط الاتجاه على السلسلة الزمنية |
| القيم على نقاط الرسم والتلميحات (Data labels, Tooltips) | مجانية* | جزئية | `frontend/src/features/dashboards/charts/BarList.tsx` | https://www.metabase.com/docs/latest/questions/visualizations/line-bar-and-area-charts.md | تظهر في القوائم الأفقية والتلميح، لا على الأعمدة والخطوط؛ لا إضافة مقاييس خاصة بالتلميح |
| ضبط المحاور والمقياس اللوغاريتمي وألوان السلاسل | مجانية* | غير منفذة | `frontend/src/features/dashboards/charts/chartConfig.ts`؛ بحثت عن logarithmic وlog scale وaxis title ولم أجده | https://www.metabase.com/docs/latest/questions/visualizations/line-bar-and-area-charts.md | لا مقياس لوغاريتمي ولا مدى يدوي ولا عناوين محاور؛ تغيير لون سلسلة بعينها |
| دائري وحلقي (Pie / Donut) | مجانية | مكتملة ضمن نطاق محدد | `frontend/src/features/dashboards/charts/PieTotal.tsx` | https://www.metabase.com/docs/latest/questions/visualizations/pie-or-donut-chart.md | خمس شرائح ملونة والباقي «أخرى»؛ لا تعديل للشرائح ولا حد أدنى مختار |
| Sunburst وBox plot وTreemap | مجانية | غير منفذة | بحثت عن sunburst في `frontend/src` و`crates` ولم أجده | https://www.metabase.com/docs/latest/questions/visualizations/pie-or-donut-chart.md | الأنواع الثلاثة |
| قمع وشلال وتدفق (Funnel, Waterfall, Sankey) | مجانية | مكتملة | `frontend/src/features/dashboards/charts/FunnelChart.tsx` | https://www.metabase.com/docs/latest/questions/visualizations/visualizing-results.md | لا شيء |
| مبعثر وفقاعي (Scatter / Bubble) | مجانية | غير منفذة | بحثت عن scatter وbubble في `frontend/src` و`crates` ولم أجده | https://www.metabase.com/docs/latest/questions/visualizations/scatterplot-or-bubble-chart.md | النوعان كلاهما |
| خريطة مناطق (Region map) | مجانية | مكتملة ضمن نطاق محدد | `frontend/src/features/dashboards/charts/regions.ts` | https://www.metabase.com/docs/latest/questions/visualizations/map.md | شبكة بلاطات لمناطق السعودية الـ13 فقط؛ لا عالم ولا دول |
| خريطة دبابيس وشبكية وGeoJSON مخصص (Pin / Grid / Custom maps) | مجانية | غير منفذة | `frontend/src/features/dashboards/charts/RegionChart.tsx`؛ بحثت عن latitude وgeojson ولم أجده | https://www.metabase.com/docs/latest/questions/visualizations/map.md | خطوط الطول والعرض وخرائط مرفوعة |
| جدول محوري (Pivot table) بمجاميع | مجانية | مكتملة ضمن نطاق محدد | `frontend/src/features/dashboards/charts/PivotChart.tsx` | https://www.metabase.com/docs/latest/questions/visualizations/pivot-table.md | المستويات المتعددة من المنشئ على MySQL وMariaDB: 3 مستويات و500 صف و24 عمودًا |
| تصويرات مخصصة (Custom visualizations SDK) | مدفوعة | غير مستهدفة | الخطة: ملف تنفيذي واحد وسياسة محتوى `crates/bi-server/src/assets.rs` | https://www.metabase.com/docs/latest/questions/visualizations/custom.md (ذُكرت في visualizing-results.md؛ لم أقرأ صفحتها) | تشغيل شيفرة إضافية في الصفحة لا يناسب أداة صغيرة بذاتها |

## اللوحات والفلاتر

| الميزة | المجانية أم المدفوعة | حالة مجهر | الدليل في مجهر | صفحة Metabase | ما ينقص بالضبط |
| --- | --- | --- | --- | --- | --- |
| لوحات ببطاقات أسئلة | مجانية | مكتملة | `crates/bi-server/src/routes/dashboards.rs` | https://www.metabase.com/docs/latest/dashboards/introduction.md | لا شيء |
| تبويبات اللوحة وترتيب البطاقات وتغيير أحجامها (Tabs, Layout) | مجانية* | مكتملة | `frontend/src/features/editor/EditorTabStrip.tsx` | https://www.metabase.com/docs/latest/dashboards/introduction.md | على الجوال ترتيب بلا سحب بقرار |
| بطاقات النص والعنوان والروابط وiframe | مجانية* | جزئية | `frontend/src/features/dashboards/textFormat.ts` | https://www.metabase.com/docs/latest/dashboards/introduction.md | نص منسق محدود وروابط. لا صور ولا جداول ولا متغيرات ولا iframe |
| نسخ لوحة أو تبويب (Duplicate dashboard / tab) | مجانية* | غير منفذة | بحثت عن duplicate dashboard ولا مسار نسخ في `frontend/src` و`crates` ولم أجده | https://www.metabase.com/docs/latest/dashboards/introduction.md | نسخ اللوحة ببطاقاتها وفلاترها؛ نسخ التبويب |
| التحديث التلقائي (Auto refresh) | مجانية* | غير منفذة | بحثت عن auto refresh في `frontend/src` و`crates` ولم أجده | https://www.metabase.com/docs/latest/dashboards/introduction.md | تحديث دوري؛ الموجود زر «تحديث الكل» |
| ملء الشاشة للعرض على التلفاز (Fullscreen) | مجانية* | غير منفذة | بحثت عن fullscreen وrequestFullscreen في `frontend/src` و`crates` ولم أجده | https://www.metabase.com/docs/latest/dashboards/introduction.md | وضع عرض بلا قوائم |
| عرض اللوحة وأقسامها وإخفاء البطاقة الفارغة (Width, Sections) | مجانية* | غير منفذة | `frontend/src/features/dashboards/TabBoard.tsx`؛ بحثت عن dashboard width وhide when empty وsection ولم أجده | https://www.metabase.com/docs/latest/dashboards/introduction.md | اختيار العرض وقوالب الأقسام؛ خيار الإخفاء |
| وصف اللوحة | مجانية* | مكتملة | `frontend/src/features/dashboards/DashboardHeader.tsx` | https://www.metabase.com/docs/latest/dashboards/introduction.md | لا شيء |
| عدة سلاسل من أسئلة مختلفة في بطاقة واحدة (Add more data) | مجانية* | غير منفذة | `frontend/src/features/editor/CardEditor.tsx`؛ بحثت عن add series ولم أجده | https://www.metabase.com/docs/latest/dashboards/multiple-series.md | البطاقة سؤال واحد |
| فلاتر اللوحة: نص ورقم وتاريخ، مفرد ومتعدد | مجانية | مكتملة ضمن نطاق محدد | `crates/bi-store/src/json_fields.rs` | https://www.metabase.com/docs/latest/dashboards/filters.md | لا نوع موقع أو معرّف أو منطقي، ولا عوامل يختارها القارئ (المعنى يكتب في SQL) |
| ربط الفلتر بالبطاقات بالاختيار من الواجهة (Field mapping / auto-connect) | مجانية* | جزئية | `frontend/src/features/editor/useQuestionFilters.ts` | https://www.metabase.com/docs/latest/dashboards/filters.md | الربط باسم المتغير داخل SQL أو شرط المنشئ؛ لا ربط تلقائي بحقل |
| قوائم القيم والقيم الافتراضية ورابط يحمل قيم الفلاتر | مجانية* | مكتملة | `crates/bi-server/src/routes/filter_values.rs` | https://www.metabase.com/docs/latest/dashboards/filters.md | لا شيء |
| فلتر إلزامي (Required filter) | مجانية* | غير منفذة | `crates/bi-store/src/json_fields.rs` (لا حقل required)؛ بحثت عن required في تعريف الفلتر ولم أجده | https://www.metabase.com/docs/latest/dashboards/filters.md | إلزام القارئ بقيمة |
| فلاتر مترابطة (Linked filters) | مجانية* | مكتملة ضمن نطاق محدد | `frontend/src/features/dashboards/useLinkedFilters.ts` | https://www.metabase.com/docs/latest/dashboards/filters.md (التفاصيل في صفحة مستقلة لم أقرأها) | زوج نصي واحد من جدول واحد؛ واللوحة لا تقبل رابطًا عامًا ولا تنبيهًا ولا تقريرًا |
| فلتر الفترة الجاهز والنسبي (Date picker) | مجانية* | مكتملة ضمن نطاق محدد | `frontend/src/features/dashboards/PeriodChip.tsx` | https://www.metabase.com/docs/latest/dashboards/filters.md | فترة من تاريخين بخيارات جاهزة؛ لا ربع أو «آخر N» يختاره القارئ بحرية |
| تبديل القارئ للتجميع يوم/أسبوع/شهر (Time grouping parameter) | مجانية* | غير منفذة | `crates/bi-store/src/json_fields.rs` (أنواع الفلاتر ثلاثة)؛ بحثت عن time grouping وtemporal unit ولم أجده | https://www.metabase.com/docs/latest/dashboards/filters.md | مبدّل على اللوحة يغير تجميع الرسوم الزمنية |
| فلاتر خاصة ببطاقة أو بعنوان (Card / header filters) | مجانية* | غير منفذة | `frontend/src/features/dashboards/FilterBar.tsx`؛ بحثت عن card filter وheading filter ولم أجده | https://www.metabase.com/docs/latest/dashboards/filters.md | الفلاتر على مستوى اللوحة فقط |
| النقر على الرسم: تصفية اللوحة أو فتح الصفوف (Cross-filtering, Drill-through) | مجانية | مكتملة ضمن نطاق محدد | `frontend/src/features/dashboards/drill.ts` | https://www.metabase.com/docs/latest/dashboards/interactive.md | حين يطابق اسم العمود اسم الفلتر؛ حتى 1000 صف وملف CSV؛ بطاقة SQL تحتاج استعلام صفوف ثانيًا |
| تفصيل إضافي من النقر (Break out by, Filter by value, Zoom) | مجانية* | غير منفذة | `frontend/src/features/dashboards/MarkMenu.tsx`؛ بحثت عن break out وzoom ولم أجده | https://www.metabase.com/docs/latest/exploration-and-organization/exploration.md | التفكيك ببعد آخر والتصفية من خلية والتكبير على فترة |
| وجهة مخصصة بالنقر: لوحة أخرى مع تمرير القيم | مجانية | مكتملة ضمن نطاق محدد | `crates/bi-server/src/routes/board_links.rs` | https://www.metabase.com/docs/latest/dashboards/interactive.md | لوحة في المشروع نفسه ومن الرسم أو الجدول فقط |
| وجهة مخصصة بالنقر: سؤال أو رابط خارجي، وسلوك لكل عمود، على مستوى اللوحة | مجانية* | غير منفذة | `frontend/src/features/editor/BoardLinkEditor.tsx`؛ بحثت عن external_url وtarget_question ولم أجده | https://www.metabase.com/docs/latest/dashboards/interactive.md | سؤال أو URL بمتغيرات، وسلوك مختلف لكل عمود. الرابط الخارجي خارج نطاق 2.12 بقرار |
| الأحداث على الرسوم الزمنية (Events and timelines) | مجانية | غير منفذة | بحثت عن timeline وannotation في `frontend/src` و`crates` ولم أجده | https://www.metabase.com/docs/latest/exploration-and-organization/events-and-timelines.md | أحداث بتاريخ ووصف تظهر على الرسوم |
| تصدير اللوحة PDF وExcel | مجانية | مكتملة | `frontend/src/features/export/pdf/document.ts` | https://www.metabase.com/docs/latest/dashboards/introduction.md | لا شيء؛ زيادة على ما توثقه الصفحة |
| صفحة تفاصيل السجل (Record detail) | مجانية* | غير منفذة | `frontend/src/features/explorer/TableView.tsx`؛ بحثت عن record detail وrow detail ولم أجده | https://www.metabase.com/docs/latest/exploration-and-organization/exploration.md | قفز بين العلاقات موجود؛ لا صفحة لسجل واحد ولا تنقل بين السجلات (questions/visualizations/detail.md) |

## النماذج والمقاييس

| الميزة | المجانية أم المدفوعة | حالة مجهر | الدليل في مجهر | صفحة Metabase | ما ينقص بالضبط |
| --- | --- | --- | --- | --- | --- |
| النماذج (Models) | أساسها مجاني وزيادتها مدفوعة | مكتملة ضمن نطاق محدد | `crates/bi-server/src/routes/catalog/models` | https://www.metabase.com/docs/latest/data-modeling/models/models.md | سؤال منشئ معتمد؛ الأسئلة المشتقة عدّ أو جمع بشرط مساواة واحد، وعلى MySQL وMariaDB فقط |
| المقاييس المشتركة (Metrics) | أساسها مجاني وزيادتها مدفوعة | مكتملة ضمن نطاق محدد | `crates/bi-server/src/routes/catalog.rs` | https://www.metabase.com/docs/latest/data-modeling/semantic-layer/metrics.md | صافي المبيعات وحده؛ لا صيغة حرة |
| الشرائح المحفوظة (Segments) | مجانية | غير منفذة | بحثت عن segment في `frontend/src` و`crates` ولم أجده | https://www.metabase.com/docs/latest/data-modeling/semantic-layer/segments.md | فلتر محفوظ للجدول يُختار في المنشئ |
| أسماء عرض للجداول والأعمدة | مجانية | مكتملة | `frontend/src/features/explorer/LabelsPanel.tsx` | https://www.metabase.com/docs/latest/data-modeling/metadata/metadata-editing.md | لا شيء |
| أوصاف الجداول والأعمدة وأنواعها الدلالية وتحويل النوع | مجانية* | جزئية | `crates/bi-server/src/routes/admin/labels.rs` | https://www.metabase.com/docs/latest/data-modeling/metadata/metadata-editing.md | أوصاف الحقول في النماذج فقط؛ لا أنواع دلالية ولا casting |
| مرجع البيانات ومسرد المصطلحات (Data reference, Glossary) | مجانية | جزئية | `frontend/src/features/workspace/data/DatabasePage.tsx` | https://www.metabase.com/docs/latest/exploration-and-organization/data-model-reference.md | تصفح الجداول والأعمدة موجود؛ لا أوصاف ولا مسرد ولا «أسئلة مرتبطة» |

## المشاركة والتضمين

| الميزة | المجانية أم المدفوعة | حالة مجهر | الدليل في مجهر | صفحة Metabase | ما ينقص بالضبط |
| --- | --- | --- | --- | --- | --- |
| رابط عام للوحة وإدارته وإلغاؤه (Public link) | مجانية | مكتملة ضمن نطاق محدد | `frontend/src/features/dashboards/share/SharePanel.tsx` | https://www.metabase.com/docs/latest/embedding/public-links.html | فلاتر مجمدة، بلا تنزيل ولا نقر؛ ممنوع على لوحات الفلاتر المترابطة وبطاقات المقياس والمقارنة |
| رابط عام لسؤال مفرد | مجانية* | غير منفذة | `crates/bi-server/src/routes/public/mod.rs`؛ بحثت عن مسار عام للأسئلة ولم أجده | https://www.metabase.com/docs/latest/embedding/public-links.html | الرابط للوحة فقط |
| تضمين الرابط العام في موقع آخر (iframe) | مجانية* | غير منفذة | `crates/bi-server/src/assets.rs` (frame-ancestors 'self')؛ بحثت عن frame-ancestors وembed ولم أجده | https://www.metabase.com/docs/latest/embedding/public-links.html | السماح بالتأطير وخيارات المظهر |
| تضمين بضيف موقّع (Guest embeds) | مجانية | غير منفذة | بحثت عن embed وsigned token في `frontend/src` و`crates` ولم أجده | https://www.metabase.com/docs/latest/embedding/introduction.md | رمز موقّع ومكوّن تضمين |
| تضمين بدخول موحّد وSDK وتضمين التطبيق كاملًا | مدفوعة | غير مستهدفة | بحثت عن embed في `frontend/src` و`crates` ولم أجده | https://www.metabase.com/docs/latest/embedding/introduction.md (ووسم الدفع من صفحة الأسعار) | موجه لمنتجات تبيع التحليلات لعملائها، ومعه multi-tenancy الممنوع |

## التنبيهات والتقارير

| الميزة | المجانية أم المدفوعة | حالة مجهر | الدليل في مجهر | صفحة Metabase | ما ينقص بالضبط |
| --- | --- | --- | --- | --- | --- |
| تنبيهات البطاقة وإدارتها كلها (Alerts) | مجانية | مكتملة ضمن نطاق محدد | `crates/bi-server/src/alerts` | https://www.metabase.com/docs/latest/questions/alerts.md | على رقم بطاقة: فوق أو تحت أو ظهور صفوف، كل ساعة أو يوم؛ لا جدولة بالدقائق أو cron |
| المستخدم ينشئ تنبيهه أو اشتراكه لنفسه | مجانية | غير منفذة | `crates/bi-server/src/routes/admin/alerts`؛ بحثت عن مسار إنشاء خارج /admin ولم أجده | https://www.metabase.com/docs/latest/permissions/notifications.md | المدير وحده ينشئ (قرار 2.25) |
| اشتراكات اللوحة المجدولة وإلغاؤها (Subscriptions) | مجانية | مكتملة ضمن نطاق محدد | `crates/bi-server/src/reports` | https://www.metabase.com/docs/latest/dashboards/subscriptions.md | يومي وأسبوعي وشهري، أرقام وجداول قصيرة بلا صور رسوم، ومستخدمو مجهر فقط |
| مرفقات CSV وXLSX وPDF في البريد | مجانية | غير منفذة | `crates/bi-server/src/reports`؛ بحثت عن attachment في مجلدي reports وmail ولم أجده | https://www.metabase.com/docs/latest/dashboards/subscriptions.md | لا مرفقات |
| فلاتر مختلفة لكل اشتراك | مدفوعة | مكتملة | `frontend/src/features/admin/reports/ReportFiltersGroup.tsx` | https://www.metabase.com/docs/latest/dashboards/subscriptions.md | لا شيء؛ موجود في مجهر مجانًا |
| مستلمون خارجيون بعناوين بريد | مجانية* | غير مستهدفة | `crates/bi-server/src/routes/admin/recipients.rs` | https://www.metabase.com/docs/latest/dashboards/subscriptions.md | قرار 2.25: البريد نسخة بيانات ولا يصل إلا لمن له صلاحية |
| إرسال إلى Slack أو Webhook | مجانية | غير منفذة | بحثت عن slack في `frontend/src` و`crates` ولم أجده | https://www.metabase.com/docs/latest/configuring-metabase/slack.md | أجّلت الخطة 2.25 قناة Slack لأنها اتصال خارجي، ولم تمنعها |

## الأشخاص والصلاحيات

| الميزة | المجانية أم المدفوعة | حالة مجهر | الدليل في مجهر | صفحة Metabase | ما ينقص بالضبط |
| --- | --- | --- | --- | --- | --- |
| الدخول بكلمة مرور أو Google مع إنشاء الحساب | مجانية | مكتملة | `crates/bi-server/src/auth/password.rs` | https://www.metabase.com/docs/latest/people-and-groups/google-sign-in.md | لا شيء |
| تغيير الشخص كلمته أو استعادتها بالبريد | مجانية* | غير منفذة | `crates/bi-server/src/routes/admin/users.rs` (المدير وحده، وأمر CLI)؛ بحثت عن change password وreset وforgot ولم أجده | https://www.metabase.com/docs/latest/people-and-groups/account-settings.md | المدير وحده يغيرها أو أمر CLI؛ لا تغيير ذاتي ولا رابط استعادة |
| التحقق بخطوتين (2FA) | مدفوعة | غير منفذة | بحثت عن totp وtwo factor في `frontend/src` و`crates` ولم أجده | https://www.metabase.com/docs/latest/people-and-groups/two-factor-authentication.md | تطبيق مصادقة ورموز استرداد وإلزام |
| الدخول عبر OIDC | مدفوعة | مكتملة | `crates/bi-server/src/auth/oidc.rs` | https://www.metabase.com/docs/latest/people-and-groups/authenticating-with-oidc.md (الوسم من صفحة الأسعار؛ لم أقرأ صفحة التوثيق) | لا شيء |
| LDAP وSAML وJWT وSCIM | أساسها مجاني وزيادتها مدفوعة | غير منفذة | بحثت عن ldap في `frontend/src` و`crates` ولم أجده | https://www.metabase.com/docs/latest/people-and-groups/ldap.md | الدليل والمجموعات؛ الثلاثة |
| إدارة الأشخاص وتعطيلهم ودعوتهم | مجانية | جزئية | `frontend/src/features/admin/users/UsersPage.tsx` | https://www.metabase.com/docs/latest/people-and-groups/managing.md | الإنشاء والتعطيل موجودان؛ لا دعوة بالبريد |
| المجموعات والأدوار (Groups) | مجانية | مكتملة ضمن نطاق محدد | `frontend/src/features/admin/roles/RolesPage.tsx` | https://www.metabase.com/docs/latest/people-and-groups/managing.md | دور واحد لكل شخص بقرار 2.32؛ Metabase يضع الشخص في عدة مجموعات |
| تفويض الإدارة (Group managers, Application permissions) | مدفوعة | غير منفذة | `frontend/src/features/admin/roles/RolesPage.tsx`؛ بحثت عن group manager وأذونات إدارة ولم أجده | https://www.metabase.com/docs/latest/people-and-groups/managing.md | مدير أو لا شيء |
| صلاحيات المجلدات وإنشاء الأسئلة وSQL لكل قاعدة | مجانية | مكتملة | `crates/bi-server/src/rbac.rs` | https://www.metabase.com/docs/latest/permissions/collections.md | لا شيء |
| صلاحيات الأعمدة وإخفاء الجداول (View data) | مدفوعة | مكتملة ضمن نطاق محدد | `frontend/src/features/admin/fields/FieldsPage.tsx` | https://www.metabase.com/docs/latest/permissions/data.md | MySQL وMariaDB؛ للتصفح لا للتأليف، ولا إخفاء عام |
| صلاحيات على الصفوف (Row and column security, impersonation, routing) | مدفوعة | غير مستهدفة | `PROJECT_PLAN.md` (ممنوع دائمًا) | https://www.metabase.com/docs/latest/permissions/row-and-column-security.md | ممنوعة بالخطة |
| صلاحية تنزيل النتائج | مدفوعة | غير منفذة | `crates/bi-server/src/routes/export`؛ بحثت عن download permission ولم أجده | https://www.metabase.com/docs/latest/permissions/data.md | من يشغّل ينزّل؛ لا منع تنزيل |
| ملخص صلاحيات الشخص | لم تحدده المصادر | مكتملة | `frontend/src/features/admin/users/PersonAccess.tsx` | https://www.metabase.com/docs/latest/permissions/introduction.md (لم أقرأها) | زيادة في مجهر |
| مفاتيح API (API keys) | مجانية | غير منفذة | بحثت عن api key لمستخدمي مجهر في `frontend/src` و`crates` ولم أجده | https://www.metabase.com/docs/latest/people-and-groups/api-keys.md | وصول برمجي بصلاحيات دور |
| مدة الجلسة وسجل الدخول وإنهاء الجلسات | أساسها مجاني وزيادتها مدفوعة | جزئية | `crates/bi-server/src/auth/session.rs` | https://www.metabase.com/docs/latest/people-and-groups/changing-session-expiration.md | مدة ثابتة 7 أيام؛ لا ضبط ولا سجل دخول ولا قائمة جلسات |

## القواعد والاتصال

| الميزة | المجانية أم المدفوعة | حالة مجهر | الدليل في مجهر | صفحة Metabase | ما ينقص بالضبط |
| --- | --- | --- | --- | --- | --- |
| MySQL وMariaDB وPostgreSQL وSQLite | مجانية | مكتملة | `crates/bi-engine/src/source.rs` | https://www.metabase.com/docs/latest/databases/connecting.md | لا شيء |
| محركات أخرى (SQL Server, BigQuery, Snowflake, ClickHouse, MongoDB...) | مجانية | غير مستهدفة | `PROJECT_PLAN.md` (القسم 1) | https://www.metabase.com/docs/latest/databases/connecting.md | خارج النطاق حتى يطلبها عميل |
| إضافة القاعدة من الواجهة واختبارها وحدودها | مجانية | مكتملة | `frontend/src/features/admin/projects/ConnectionTest.tsx` | https://www.metabase.com/docs/latest/databases/connecting.md | لا شيء |
| اتصال مشفّر ونفق SSH (SSL, SSH tunnel) | لم تحدده المصادر | جزئية | `docs/deploy/install.md` | https://www.metabase.com/docs/latest/databases/ssl-certificates.md | التحقق من الشهادة عبر رابط في البيئة فقط لا من الشاشة؛ لا نفق SSH مدمجًا |
| مزامنة البنية ومسح قيم الحقول (Sync and scan) | مجانية* | مكتملة ضمن نطاق محدد | `crates/bi-server/src/routes/explorer` | https://www.metabase.com/docs/latest/databases/sync-scan.md | قراءة البنية عند الطلب واقتراح قيم؛ لا جدول مزامنة ولا إحصاءات للحقول |
| رفع ملف CSV (Uploads) | مجانية | غير مستهدفة | `PROJECT_PLAN.md` (لا كتابة على المصادر) | https://www.metabase.com/docs/latest/databases/uploads.md | ينشئ جداول في قاعدة المشروع |
| المنطقة الزمنية للتقارير وأول أيام الأسبوع | مجانية* | جزئية | `crates/bi-server/src/dates` | https://www.metabase.com/docs/latest/configuring-metabase/timezones.md | إزاحة ثابتة للتقارير ومنطقتان لمقارنة الفترات؛ لا ضبط عام ولا أول يوم للأسبوع من الواجهة |
| تخزين مؤقت للنتائج (Caching) | أساسها مجاني وزيادتها مدفوعة | مكتملة ضمن نطاق محدد | `crates/bi-server/src/query/cache.rs` | https://www.metabase.com/docs/latest/configuring-metabase/caching.md | 60 ثانية و8 ميجابايت ثابتة؛ لا سياسات |

## التنظيم والبحث

| الميزة | المجانية أم المدفوعة | حالة مجهر | الدليل في مجهر | صفحة Metabase | ما ينقص بالضبط |
| --- | --- | --- | --- | --- | --- |
| المجلدات المتداخلة ونقل العناصر (Collections) | مجانية | مكتملة | `crates/bi-server/src/routes/workspace.rs` | https://www.metabase.com/docs/latest/exploration-and-organization/collections.md | لا شيء؛ واحدًا واحدًا |
| النقل والحذف بالجملة | مجانية* | غير منفذة | `frontend/src/features/browse/RowMenu.tsx`؛ بحثت عن bulk وselect all ولم أجده | https://www.metabase.com/docs/latest/exploration-and-organization/collections.md | تحديد عدة عناصر |
| تثبيت العناصر في المجلد والمفضلة (Pinning, Bookmarks) | مجانية* | جزئية | بحثت عن pin لمجلد في `frontend/src` و`crates` ولم أجده | https://www.metabase.com/docs/latest/exploration-and-organization/collections.md | المفضلة شخصية وللوحات فقط؛ لا تثبيت يراه الجميع ولا مفضلة للأسئلة والمجلدات |
| الرئيسية: آخر ما فُتح ولوحة افتراضية | مجانية* | جزئية | `frontend/src/features/browse/HomeRecent.tsx` | https://www.metabase.com/docs/latest/exploration-and-organization/exploration.md | آخر ما فُتح والمفضلة موجودان؛ لا اختيار لوحة رئيسية |
| المجموعة الشخصية (Personal collection) | مجانية | غير منفذة | بحثت عن personal folder في `frontend/src` و`crates` ولم أجده | https://www.metabase.com/docs/latest/exploration-and-organization/collections.md | مساحة خاصة للمسودات |
| البحث العام واختصارات لوحة المفاتيح (Cmd+K) | مجانية | جزئية | `frontend/src/features/find/SearchDialog.tsx` | https://www.metabase.com/docs/latest/exploration-and-organization/exploration.md | البحث في الأسماء والجداول والأعمدة فقط؛ لا أوصاف أو نص SQL ولا تصفية بالمنشئ أو التاريخ ولا قائمة اختصارات |
| سجل الإصدارات والاستعادة (Version history) | مجانية | غير منفذة | بحثت عن revision وhistory للمحتوى في `frontend/src` و`crates` ولم أجده | https://www.metabase.com/docs/latest/exploration-and-organization/history.md | حتى 15 نسخة سابقة والرجوع إليها |
| سلة المهملات والاستعادة (Trash) | مجانية | مكتملة ضمن نطاق محدد | `frontend/src/features/trash/TrashPage.tsx` | https://www.metabase.com/docs/latest/exploration-and-organization/delete-and-restore.md | اللوحات والأسئلة فقط، لا المجلدات ولا البطاقات |
| التحقق من المحتوى والمجموعات الرسمية (Verification, Official) | مدفوعة | غير منفذة | بحثت عن verified في `frontend/src` و`crates` ولم أجده | https://www.metabase.com/docs/latest/exploration-and-organization/content-verification.md | وسم المعتمد وترجيحه في البحث |
| تحليل تلقائي (X-rays) | مجانية* | غير منفذة | بحثت عن x-ray في `frontend/src` و`crates` ولم أجده | https://www.metabase.com/docs/latest/exploration-and-organization/x-rays.md | لوحة مقترحة من جدول |
| المستندات السردية والتعليقات (Documents) | مجانية* | غير منفذة | بحثت عن document وcomment في `frontend/src` و`crates` ولم أجده | https://www.metabase.com/docs/latest/documents/introduction.md | نص مع رسوم وتعليقات ومنشن |

## الإدارة والتشغيل

| الميزة | المجانية أم المدفوعة | حالة مجهر | الدليل في مجهر | صفحة Metabase | ما ينقص بالضبط |
| --- | --- | --- | --- | --- | --- |
| لغات الواجهة والوضع الداكن | مجانية | مكتملة | `frontend/src/i18n/languages.ts` | https://www.metabase.com/docs/latest/configuring-metabase/localization.md | العربية والإنجليزية كاملتان والثماني الأخرى تُكمَّل بالإنجليزية |
| هوية المؤسسة: اسم وشعار وألوان (Appearance) | مدفوعة | مكتملة | `frontend/src/features/admin/identity/IdentityPage.tsx` | https://www.metabase.com/docs/latest/configuring-metabase/appearance.md | لا شيء |
| سجل الاستعلامات والمتعثرة منها (Erroring questions, logs) | أساسها مجاني وزيادتها مدفوعة | مكتملة | `frontend/src/features/admin/querylog/QueryLogPage.tsx` | https://www.metabase.com/docs/latest/monitor/start.md | لا شيء في سجل الاستعلام |
| تحليلات الاستخدام (Usage analytics) | مدفوعة | جزئية | `crates/bi-store/src/repos/query_logs` | https://www.metabase.com/docs/latest/usage-and-performance-tools/usage-analytics.md | لا مشاهدات لكل لوحة ولا تدقيق لإجراءات المدير |
| النسخ الاحتياطي وأوامر سطر الأوامر | مجانية | مكتملة ضمن نطاق محدد | `crates/bi-server/src/backup.rs` | https://www.metabase.com/docs/latest/installation-and-operation/backing-up-metabase-application-data.md | إنشاء مدير وكلمة مرور ونسخ ونقل |
| نقل المحتوى والإعداد بملف (Serialization, Config file) | مدفوعة | جزئية | `frontend/src/features/dashboards/exportYaml.ts` | https://www.metabase.com/docs/latest/installation-and-operation/serialization.md | تصدير وصف اللوحة YAML واستيراد مسودة JSON ومتغيرات بيئة؛ لا دورة كاملة ولا تعريف أشخاص وقواعد بملف |
| الإعداد الأول من المتصفح والتشغيل بملف واحد أو Docker | مجانية | مكتملة | `frontend/src/features/auth/SetupPage.tsx` | https://www.metabase.com/docs/latest/installation-and-operation/installing-metabase.md (لم أقرأها؛ المجانية من صفحة الأسعار) | لا شيء |
| الكتابة على المصدر (Actions, Transforms, Data apps, Model persistence) | أساسها مجاني وزيادتها مدفوعة | غير مستهدفة | `PROJECT_PLAN.md` (ممنوع دائمًا) | https://www.metabase.com/docs/latest/data-modeling/data-actions.md | ممنوعة بالخطة |

## الذكاء الاصطناعي

| الميزة | المجانية أم المدفوعة | حالة مجهر | الدليل في مجهر | صفحة Metabase | ما ينقص بالضبط |
| --- | --- | --- | --- | --- | --- |
| مساعد بلغة طبيعية داخل التطبيق أو Slack (Metabot) | مجانية | غير منفذة | `frontend/src/features/assistant/AssistantPage.tsx` (صفحة إذن للموصل لا دردشة)؛ بحثت عن chat وmetabot ولم أجده | https://www.metabase.com/docs/latest/ai/metabot.md | دردشة داخلية ومزوّد يختاره المالك |
| توليد SQL وإصلاحه وتحليل الرسوم والبحث الاستكشافي (Research) | مجانية | غير منفذة | `frontend/src/features/editor/SqlEditor.tsx`؛ بحثت عن generate SQL وfix error ولم أجده | https://www.metabase.com/docs/latest/ai/metabot.md | غير موجود داخل مجهر |
| خادم MCP لعملاء الذكاء الاصطناعي | مجانية | مكتملة ضمن نطاق محدد | `crates/bi-server/src/routes/admin/assistant` | https://www.metabase.com/docs/latest/ai/mcp.md | موصل محلي يشارك أسماء مسموحة ويقترح لوحة للمراجعة؛ لا تشغيل استعلام ولا قراءة قيم، بقرار خصوصية |
| ضوابط استخدام الذكاء الاصطناعي لكل مجموعة | مدفوعة | مكتملة ضمن نطاق محدد | `crates/bi-server/src/routes/admin/assistant/policy.rs` | https://www.metabase.com/docs/latest/ai/usage-controls.md | سياسة لكل دور للأسماء المشاركة؛ لا حدود رموز أو رسائل |

## ما يستحق النظر من الناقص والجزئي

قاعدة لا تتغير: لوحات الفلاتر المترابطة وبطاقات المقياس ومقارنة الفترات لا تنال رابطًا عامًا ولا تنبيهًا ولا تقريرًا، مهما أُضيف. تقدير الحاجة والتكرار والحجم رأي لا قياس. ترتيب البناء المقترح في [ما بعد 2.12](next.md).

| الميزة | من يحتاجها وكم مرة | ما يجب بناؤه | الذاكرة وقواعد المصدر | خطر على الصلاحيات واللوحات الخاصة | الحجم وسببه |
| --- | --- | --- | --- | --- | --- |
| نسخ لوحة وسؤال | كل مؤلف؛ أسبوعيًا | خادم وصفحة، بلا ترحيل | الذاكرة: لا يُذكر. المصدر: لا استعلام | النسخة تخضع لصلاحية البناء في المجلد المقصود وصلاحية SQL. لا تُنسخ الروابط العامة ولا التنبيهات | صغير: نسخ صفوف موجودة داخل معاملة واحدة، وتحتاج بطاقات المقياس والفلاتر المترابطة عناية |
| التحديث التلقائي وملء الشاشة | شاشات المتابعة؛ يوميًا | صفحة فقط (واللوحة العامة أيضًا) | ذاكرة الخادم ثابتة؛ استعلامات متكررة على المصدر يحدها الكاش 60 ثانية وأقل فاصل دقيقة | الجلسة تبقى مفتوحة على شاشة؛ مدتها 7 أيام. لا أثر على الروابط | صغير: مؤقت ووضع عرض |
| خط الهدف على الرسوم | المدير والمتابعون؛ أسبوعيًا | خادم (حقل في إعداد الرسم) وصفحة، بلا ترحيل | لا أثر | لا أثر | صغير: الهدف والنطاقات موجودة في بطاقة التقدم |
| التنسيق الشرطي في الجداول والمحوري | قارئ الجداول؛ يوميًا | خادم (إعداد الرسم) وصفحة | لا أثر على الخادم؛ التدرج يُحسب في المتصفح | لا أثر؛ لا يشمل ملفات التصدير | متوسط: محرر قواعد وألوان تعمل في الوضعين |
| أعمدة مكدسة ونسب 100% | كل من يقارن تركيبة؛ أسبوعيًا | خادم (إعداد) وصفحة | لا أثر | لا أثر | صغير: خيار في مكتبة الرسم المستعملة |
| القارئ يبدّل التجميع يوم/أسبوع/شهر | قارئ اللوحات الزمنية؛ يوميًا | خادم وصفحة؛ قد لا يلزم ترحيل | استعلام جديد لكل اختيار؛ كاش منفصل لكل قيمة | يجب أن يولّد الخادم SQL من قائمة مغلقة عبر الحارس. تثبّت في الروابط العامة | متوسط: يلزم المنشئ أو متغير قالب خاص |
| فرز القارئ لجدول البطاقة | كل قارئ؛ يوميًا | صفحة فقط | لا أثر؛ فرز المحمّل فقط | لا أثر | صغير: الفرز موجود في المكوّن. يجب التصريح إن كانت النتيجة مقصوصة |
| القيم على الأعمدة والخطوط | قارئ اللوحة والتقرير؛ يوميًا | خادم (إعداد) وصفحة | لا أثر | لا أثر | صغير: رسم تسميات في اللوحة القماشية مع تجنب التزاحم |
| تغيير الشخص كلمة مروره | كل مستخدم بكلمة مرور؛ نادر لكنه أمان أساسي | خادم وصفحة | لا أثر | يلزم طلب الكلمة الحالية وإنهاء بقية الجلسات | صغير: التجزئة وإنهاء الجلسات موجودان |
| التحقق بخطوتين | المدير ومن يدخل بكلمة مرور؛ عند كل دخول | خادم وصفحة وترحيل | لا أثر يذكر | يقوي الحماية؛ يحتاج رموز استرداد وأمر استعادة | متوسط: تدفق دخول جديد. قد تلزم مكتبة خارج القسم 3 |
| سجل الإصدارات والاستعادة | المؤلفون؛ عند الخطأ | خادم وصفحة وترحيل | حجم SQLite يزيد؛ حد مكتوب مثل 15 نسخة | الاستعادة تعيد فحص الصلاحيات وأقفال الروابط، ولا تعيد رابطًا ملغى | كبير: اللوحة موزعة على جداول كثيرة |
| إرسال إلى Slack أو Webhook | فرق تعمل في Slack؛ يوميًا | خادم وصفحة وترحيل | طابور بحد مكتوب؛ لا حمل إضافي على المصدر | خروج بيانات لقناة لا تتحقق من الصلاحيات؛ لا تشمل اللوحات الخاصة | متوسط: قناة ثانية تخالف قرار 2.25 فتحتاج قرارًا |
| رسم مبعثر وفقاعي | المحلل؛ أحيانًا | خادم (نوع رسم) وصفحة | حد للنقاط؛ لا أثر على الخادم | لا أثر | متوسط: نوع جديد في المحرر والتصدير |
| مرفقات البريد (CSV/XLSX) | مستلمو التقارير؛ أسبوعيًا | خادم | أخطر على الذاكرة: يلزم كتابة صفًا صفًا وحد بايت | نسخة بيانات أكبر بالبريد؛ لا تشمل لوحات الفلاتر المترابطة وبطاقات المقياس والمقارنة | متوسط: كاتب XLSX موجود |
| اشتراك الشخص لنفسه وتنبيهه الخاص | القراء؛ أسبوعيًا | خادم وصفحة | استعلامات مجدولة أكثر على المصدر؛ حد لكل شخص | يعاد فحص صلاحيته عند كل إرسال؛ ممنوع على اللوحات الخاصة | متوسط: الجداول قائمة والعمل في الصلاحيات |
| سجل الأحداث على الرسوم الزمنية | متابعو المبيعات؛ شهريًا | خادم وصفحة وترحيل | لا أثر | الحدث يتبع صلاحية المجلد ويظهر في العام إن اختير | متوسط: كيان جديد ورسم علامات |
| إجراءات النقر الأوسع (رابط خارجي، سؤال) | مؤلفو اللوحات؛ أسبوعيًا | خادم وصفحة | لا أثر | الرابط الخارجي يسرّب القيم خارج النظام؛ السؤال يلزم فحص صلاحيته؛ لا يظهر في العام | متوسط: يبنى على ربط اللوحات |
| المستخدم يقرأ تفاصيل سجل (Record detail) | من يتصفح الجداول؛ يوميًا | خادم وصفحة | استعلام صف واحد | يحترم صلاحيات الحقول | صغير: المتصفح والقفز بالعلاقات قائمان |
| مقاطع SQL محفوظة | كتّاب SQL؛ أسبوعيًا | خادم وصفحة وترحيل | لا أثر | النص يمر بالحارس بعد الدمج؛ رؤيته حسب من يكتب SQL | متوسط: توسعة محلل القالب |
| تثبيت العناصر في المجلد | الجميع؛ يوميًا | خادم وصفحة وترحيل | لا أثر | التثبيت لمن يبني في المجلد | صغير: عمود وترتيب |
