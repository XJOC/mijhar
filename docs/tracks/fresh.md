# الجواب أولاً: صفحة السؤال، وإنشاء السؤال، واللوحة

طلب المالك (2026-12-22): الشاشات فيها تشتت والعين لا تعرف أين تذهب، والرقم في سؤال يملأ الشاشة صغير. قال: "اللي يفيد تغير التفكير"، ثم عن النموذج الأول: "صار فيه اخفاء بزيادة باقي الازرار، وانشاء السؤال ما حطيت الاعمدة والجداول"، ثم: "ابدا بالبناء بشكل منفصل وعجل، اكثر من agents".

**البناء منفصل:** كل شيء على فرع `track/fresh`. **لا يُدمج في `main` قبل أن يجرّبه المالك ويوافق.** الفرع مبني فوق `track/result-files` (النسخ والتنزيل)، فدمجه في `main` يدمجه معه.

التصميم في `DESIGN.md`: قسم "The Answer Leads"، وصفحة السؤال في "Saved questions"، و"Question builder"، و"Dashboard head" و"Enlarged card". ما يخالفه في سطور أقدم يغلبه هذا.

## القرارات
* **DRY:** ما يفعله العمود عند الضغط وعند السحب من جدول واحد (`builder/columnActions.ts`). محررات الشرط والحساب والتقسيم والربط الموجودة تُستعمل كما هي. مسرح الجواب صنف واحد (`.answer-stage`) لصفحة السؤال والمنشئ والبطاقة المكبّرة.
* **KISS:** لا مكتبة سحب؛ سحب المتصفح نفسه. ولا صفحة جديدة ولا مسار جديد.
* **YAGNI:** لا مقارنة تلقائية بفترة سابقة، ولا شكل جديد من الرسوم، ولا إعداد يعيد الشكل القديم.
* **SSOT:** تعريف السؤال (`BuilderDef`) لا يتغير، ولا عقد الـAPI، ولا الخادم. أسماء الجداول والأعمدة من أسماء المدير الموجودة.
* **الأداء:** لا استعلام جديد: البطاقة المكبّرة تعرض النتيجة الموجودة، وقائمة الأعمدة من المخطط المقروء أصلاً. المنشئ يبقى حزمة تُحمّل عند فتحه. الحزمة الأولى لا تزيد أكثر من 2 KB مضغوطة.

## شكلا البطاقات (ملاحظة المالك 2026-12-22)
"عندنا خيارين منفصلة أو متلاصقة وانت حطيت خيار واحد". إعداد المؤسسة `board_layout` يصل إلى الشاشات الثلاث كلها عبر `useBoardLayout`، كما في "Both card shapes, everywhere" في `DESIGN.md`. كل شاشة وكل حالة تُفحص بالشكلين، ولكل مكوّن جديد يتغير بالشكل اختبار بالشكلين. لا إعداد جديد ولا افتراضي جديد.

## قواعد الوكلاء الأربعة
1. فرعك من `track/fresh` باسم `track/fresh-<name>`، وworktree خاص بك أُنشئ لك. commit صغير بالإنجليزية لكل خطوة تعمل، بلا سطور attribution.
2. عدّل ملفاتك فقط. ملف خارجها تحتاجه: اكتب السبب في ردك ولا تعدّله. `DESIGN.md` و`tokens.css` و`docs/` للمدير.
3. الترجمة: مفاتيحك بالبادئة المكتوبة لك، كتلة واحدة متصلة في الموضع المكتوب لك، في `ar.json` و`en.json` معاً. أعد استعمال مفتاح موجود قبل كتابة جديد.
4. لا حذف قدرة موجودة. كل ما كان يصل إليه المستخدم يبقى يصل إليه، بالاسم.
5. قبل التسليم: `npm run typecheck` و`npm run lint` و`npm run test` و`npm run build` في `frontend/`، و`scripts/check-rules.sh`. ثم انظر إلى شاشاتك فعلاً في الأحجام الثلاثة وأصلح ما تراه.
6. اختبار لكل سلوك جديد، بجانب ملفه، بأسلوب الاختبارات الموجودة.

## أ. صفحة السؤال (`track/fresh-question`)
الملفات: `features/questions/{QuestionPage,QuestionHeader,QuestionResult,QuestionDashboards}.tsx` واختباراتها، و`features/dashboards/charts/{kpiParts,KpiCard,KpiSeriesCard,ProgressCard,GaugeCard,TrendLine}.tsx` و`charts/trend.ts` واختباراتها. البادئة `question.`، بعد آخر مفتاح `question.` موجود.
1. الصفحة تملأ النافذة: السطر الأول المكان والاسم والأفعال بأسمائها، والثاني الفلاتر ومفتاح "الرسم | الجدول"، والباقي مسرح الجواب.
2. `KpiFigure` يكبر مع حاويته حتى `--figure-max` (44px على اللوحة، وأكبر على المسرح). رقم طويل لا يُقص ولا يخرج. المقارنة وخط السلسلة يكبران معه بقدر معقول.
3. سؤال رقم واحد: `data-figure` على المسرح، والرقم في الوسط عمودياً.
4. الجدول يملأ المسرح ويمرّر داخله، ورأسه ثابت.
5. مقبول حين: عند 1440×900 المسرح 60% من الارتفاع فأكثر للأشكال كلها، والرقم 120px فأكثر لإجمالي المبيعات، ولا تمرير أفقي في أي حجم.

## ب. رف الأعمدة وبداية السؤال (`track/fresh-shelf`)
الملفات: `features/builder/{ColumnShelf,ColumnMenu,ColumnStrip,TableStart}.tsx` (جديدة، ومعها `*.test.tsx`)، و`features/builder/{TablePanel,ColumnPanel,columnPicker,starters}` إن لزم. البادئة `shelf.`، بعد `builder.search_table`.
العقد مع ج: `ColumnShelf` و`TableStart` بلا خصائص غير هذه، ويقرآن الباقي من `useBuilderEnv()`:
```ts
export function ColumnShelf(props: { onOpen: OpenPanel; missing: Missing[] }): ReactNode   // الرف، وعلى الجوال الشريط
export function TableStart(props: { onSql: (() => void) | undefined; head?: ReactNode }): ReactNode // صفحة "من أي جدول تبدأ؟"؛ head لاختيار القاعدة
```
1. الرف كما في `DESIGN.md`: رأس الجدول و"غيّر الجدول"، بحث، أعمدة الجدول، ثم أعمدة كل جدول مربوط أو مرتبط، والأعمدة المحسوبة، ثم "عمود محسوب" و"اربط جدولاً".
2. الضغط على عمود يفتح قائمة أفعاله (`columnActions`) ويطبّق المختار فوراً (`applyColumnAction` ثم `onDef`)؛ الشرط يفتح محرره عبر `onOpen`.
3. السحب عبر `columnDrag.ts`. لوحة المفاتيح تصل إلى كل ما يصل إليه السحب، عبر القائمة.
4. ما كان في `StepData` عن الربط ينتقل إلى رأس الجدول المربوط: نوع الربط ومفاتيحه (يفتح `join-edit`)، وتحذير تكرار الصفوف، وفحص الربط (`JoinStats`)، وما حُذف من القاعدة (`MissingNotes`).
5. `TableStart`: صف لكل جدول باسمه وحتى ستة من أعمدته وعدد صفوفه، والبحث يطابق أسماء الأعمدة أيضاً. قاعدة فيها 20 جدولاً تُقرأ بسهولة: الجداول المسمّاة أولاً ثم الأكبر.

## ج. مكتب السؤال (`track/fresh-desk`)
الملفات: `features/builder/{QuestionPanel,StepData,StepChoices,StepSection,Pill,StagePreview}.tsx` و`builder.css`، و`features/builder/DeskLayout.tsx` و`RowDrop.tsx` (جديدان)، و`features/editor/{WidgetEditor,BuilderSide,BuilderQueryPanel,SourceTabs,PreviewArea,PreviewTabs,PreviewCard,QuestionPreview,SettingsColumn,EditorHeader,QuestionEditor}.tsx` و`features/editor/useLeaveGuard.ts` (جديد)، واختباراتها. البادئة `desk.`، بعد `builder.side_question`.
1. المكتب ثلاثة أجزاء: لوحة جانبية بتبويبي "الأعمدة" و"الشكل"، والصفوف الأربعة، والجواب على المسرح. رأس الاسم والحفظ يبقى.
2. الصفوف الأربعة تستقبل العمود المسحوب (`draggedColumn` و`dropAction` و`applyColumnAction`)، وتقول لماذا لا تقبل.
3. سطر الأدوات و"المزيد" كما في `DESIGN.md`. كل ما في التبويبات القديمة (فلاتر السؤال، والصفوف عند النقر، والمراحل، ومعاينة الخطوة، وتحرير SQL) يبقى يُفتح بالاسم.
4. سؤال تأكيد واحد عند الخروج بتعديل لم يُحفظ، في محرر السؤال ومحرر البطاقة: زر "إلغاء"، وروابط المسار، ورجوع المتصفح، وإغلاق التبويب.
5. بطاقة SQL ومن يملك الشكل وحده: شاشتهما كما هي، وتأخذ سؤال التأكيد فقط.
6. مقبول حين: عند 1440×900 ومع حساب وتقسيم وشرط، يبدأ الجواب قبل 420px ويأخذ 45% من الارتفاع فأكثر. وعند 390px يظهر أول الجواب تحت الصفوف.
7. حتى يصل عمل ب، اكتب بديلين مؤقتين بالعقد نفسه في `ColumnShelf.tsx` و`TableStart.tsx` ولا تعمل لهما commit.

## د. اللوحة (`track/fresh-board`)
الملفات: `features/dashboards/{DashboardHeader,DashboardContent,FilterBar,TabStrip,WidgetHeader,WidgetCard,CardMenu,CardBody,DownloadMenu}.tsx` و`features/dashboards/cardTools.ts` و`features/dashboards/{EnlargedCard,BoardBar}.tsx` (جديدان)، و`features/dashboards/{FilterField,ValueListFilter,ValueListPanel,ValuePanelShell}.tsx`، و`features/export/ExportPanel.tsx` و`features/dashboards/share/SharePanel.tsx` (زر الفتح وحده)، واختباراتها. البادئة `board.`، بعد آخر مفتاح `dashboard.` متصل.
1. رأس اللوحة بأفعال مسمّاة كما في `DESIGN.md`، وللمشاهد أفعاله.
2. التبويبات والفلاتر تبقى أعلى اللوحة عند التمرير، ومعها الاسم. القاعدة عند ضيق الارتفاع في `DESIGN.md`.
3. كل بطاقة: "كبّر" و"⋯" ظاهران دائماً، بلا أدوات تظهر عند المرور فقط.
4. البطاقة المكبّرة على مسرح الجواب، من النتيجة الموجودة وبلا استعلام.
5. خلل على الجوال: قائمة الفلتر الثابت تغطي زر "تطبيق". أصلحه.
6. وضع الترتيب والمعاينة في محرر البطاقة والصفحة العامة وPDF: لا تتغير وظيفتها. تأكد منها.
