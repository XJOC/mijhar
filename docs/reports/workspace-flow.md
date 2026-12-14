# مراجعة تجربة مجهر والرسم الدائري

توقف الفحص الأول بسبب أربع علامات اتجاه مخفية في السطور من ٧ إلى ١٠ من تقرير `docs/reports/focus-implementation.md` الموجود على `main`. التقرير خارج حدود هذا المسار. يعالج مسار توثيق مستقل هذه العلامات قبل إعادة الفحص.

حذف مسار `report-direction` العلامات فقط، واجتاز الفحص واندُمج في `main` عند `2354875b`. دُمج بعدها `main` في هذا المسار قبل التحقق الكامل.

## النتيجة والافتراضات

- كان الرسم يحتفظ بأول خمس فئات مهما كان حجم الفئة التالية. اخترنا لمجهر الاحتفاظ بأول ١٢ فئة بترتيب النتيجة، ثم بكل فئة حصتها ١٪ فأكثر. يجمع «أخرى» ما تبقّى إن كانت فئتين أو أكثر. هذا قرار محلي مستلهم من [خيار الحد الأدنى للشريحة في Metabase](https://www.metabase.com/docs/latest/questions/visualizations/pie-or-donut-chart) ويعمل تلقائيًا. لا إعداد جديد. لم يتغير تجميع سلاسل الرسوم الأخرى.
- بقيت ألوان الواجهة والشرائح الخمس الأولى كما هي. تشتق الشرائح الزائدة درجات من ألوان الرسم الحالية. تبقى قواعد إخفاء الأسماء في البطاقات القصيرة أو الضيقة كما كانت. في PDF ترسم الدائرة الشرائح ذاتها ويظل عدد الأسماء المطبوعة محدودًا بالمساحة، من دون تمرير. لم يُجرّب ملف PDF يدويًا.
- أسماء الجداول في SQL للقراءة من الطلب الموجود أصلًا. لم تُضف صلاحيات أو طلبات تنفيذ. يملأ رابط السؤال مصدر MySQL في المنشئ الذي يطبّق قواعد المعاينة الحالية. اختيار المصدر مشروط بتوافر القاعدة. لا أسئلة مفتوحة.
- المقارنة المحلية `Mijhar-Workspace-Flow.html` خارج المستودع، وتضم لقطات Chromium من التطبيق نفسه ببيانات تجريبية قبل التعديل وبعده.

## الملفات

- `docs/tracks/workspace-flow.md` يحدد نطاق الشاشات وفحوصها.
- `docs/reports/workspace-flow.md` يسجّل النتائج وحدود التحقق.
- `DESIGN.md` يوثّق تجميع الشرائح والتنقل وأدوات اللوحة والمحرّر.
- `frontend/src/features/dashboards/charts/chartData.ts` يطبّق حد النسبة ويحتفظ بأرقام الصفوف.
- `frontend/src/features/dashboards/charts/chartData.test.ts` يغطي النسبة الحدية والمجموع والفئة الوحيدة والقيم الفارغة والسالبة والأصفار.
- `frontend/src/features/dashboards/charts/ResultChart.tsx` يربط التصفية بالصفوف الأصلية بعد ضم فئات متفرقة.
- `frontend/src/features/dashboards/charts/palette.ts` يشتق درجات للشرائح بعد الخامسة.
- `frontend/src/features/dashboards/charts/palette.test.ts` يتحقق من حفظ ألوان البداية وتمييز الباقي عن الرمادي.
- `frontend/src/features/dashboards/charts/PieNames.tsx` يتيح التمرير ويعرض الأسماء القصيرة على الجوال في عمودين والطويلة بعرض الصف.
- `frontend/src/features/browse/HomeRecent.tsx` يحدّد المجلد الحالي من الشجرة ويصل الجدول بقاعدته.
- `frontend/src/features/browse/HomeRecent.test.ts` يتحقق من تفضيل الموقع الحالي على القديم.
- `frontend/src/features/browse/DashboardTile.tsx` يفصل رابط المكان عن رابط فتح العنصر.
- `frontend/src/features/workspace/data/grids.test.tsx` يثبت الوجهات الأربع من بطاقتي الرئيسية.
- `frontend/src/features/workspace/treeModel.ts` يحسب عتبة البحث عبر المستويات ويتوقف عند العنصر التاسع.
- `frontend/src/features/workspace/ProjectsTree.tsx` يتيح التصفية حتى مع مشروع واحد.
- `frontend/src/features/workspace/ProjectsTree.test.tsx` يختبر العتبة في مجلد مغلق.
- `frontend/src/features/workspace/FolderBranch.tsx` يعرض مطابقات المجلد الحالي ويخفي أدوات الطي وقت التصفية.
- `frontend/src/features/dashboards/DashboardHeader.tsx` يقدّم التعديل والتحديث ويسمح بالتفاف العنوان الطويل.
- `frontend/src/features/dashboards/DashboardRoles.test.tsx` يثبت ترتيب الإجراءات حسب الصلاحية.
- `frontend/src/features/export/ExportPanel.tsx` يختصر التصدير إلى أيقونة مسمّاة على الهاتف.
- `frontend/src/features/create/NewButton.tsx` يلتقط القاعدة النشطة والجدول من الصفحة.
- `frontend/src/features/create/newItems.ts` يمرر المصدر لخيارَي السؤال وSQL.
- `frontend/src/features/create/newChoices.ts` يضمّن الجدول في رابط المنشئ مع القاعدة فقط.
- `frontend/src/features/create/newChoices.test.ts` يختبر ترميز أسماء الجداول وفصل المحررين.
- `frontend/src/features/editor/QuestionEditorPage.tsx` يقيّد الجدول بالقاعدة المطلوبة عند فتح سؤال جديد.
- `frontend/src/features/editor/QuestionEditorPage.test.tsx` يختبر اختيار المصدر ورسالة نقص الاسم وتجاهل الجدول عند تعذّر القاعدة.
- `frontend/src/features/editor/WidgetEditor.tsx` يشارك بيانات المخطط مع الإكمال واستعراض الجداول.
- `frontend/src/features/editor/QueryPanel.tsx` يفتح الاستعراض بجانب SQL أو تحته ويمنع حفظ المسودة عند البحث.
- `frontend/src/features/editor/SqlTables.tsx` يبحث باسم الجدول أو العمود ويعرض الأعمدة وأنواعها عند التوسيع.
- `frontend/src/features/editor/SqlTables.test.tsx` يختبر البحث والتحميل والفراغ والتوسيع الأولي.
- `frontend/src/features/editor/PreviewArea.tsx` يمرر زر التشغيل إلى شريط التبويبات.
- `frontend/src/features/editor/PreviewTabs.tsx` يبقي التشغيل ظاهرًا مع الصفوف ويصحح الانتقال بمفتاحي البداية والنهاية.
- `frontend/src/features/editor/PreviewTabs.test.tsx` يثبت وجود زر واحد خارج لوحتي التبويبات.
- `frontend/src/features/editor/QuestionEditor.tsx` يصحح طلب الاسم للسؤال ذي المصدر الجاهز ويفصل التشغيل عن إطار الرسم.
- `frontend/src/features/editor/QuestionPreview.tsx` يقتصر على معاينة السؤال.
- `frontend/src/features/editor/CardEditor.tsx` يعتمد التشغيل المشترك لبطاقة اللوحة.
- `frontend/src/features/editor/PreviewBoard.tsx` يزيل ربط التشغيل بسطر الحجم.
- `frontend/src/i18n/ar.json` يضيف نصوص الجداول ويختصر البحث في الشجرة.
- `frontend/src/i18n/en.json` يقابلها بالنصوص الإنجليزية.

## التحقق

- اجتاز Chromium ست عشرة حالة بعد التعديل تجمع العربية والإنجليزية والفاتح والداكن بعروض ٣٢٠ و٣٩٠ و٧٦٨ و١٤٤٠، وحالتين مرجعيتين قبل التعديل. أُعيدت حالات الهاتف الثماني بعد تحسين التفاف الأسماء. لم يظهر تمرير أفقي للصفحة. شملت التجربة روابط الرئيسية والبحث وإجراءات اللوحة وفتح سؤال من جدول وتشغيل SQL من تبويب الصفوف.
- ضم مثال الدائرة ١٦ مدينة و١٢٤٨ طلبًا. انخفضت «أخرى» من ٤٩٪ إلى ٠٫٤٪ وبقي المجموع نفسه. نقر الاسم الأخير أو الوصول إليه بالمفتاح `End` ثم `Enter` صفّى الأحساء. لا إجراء على «أخرى». شمل اختبار المشاهد ٢٠ اسمًا طويلًا وصلاحيات أزرار اللوحة. جُرّبت إعادة المحاولة في مخطط SQL وتبديل القاعدة إلى مخطط فارغ.
- استخدمت التجربة خادمًا محليًا يحاكي الردود، وأُوقف خادما المعاينة. لم تُستعمل بيانات المالك أو قاعدة حية. فُحصت صفحة المقارنة عند ٣٢٠ و٣٩٠ و١٤٤٠ مع تبديل العرض والتكبير والإغلاق.
- مجموع ملفات JS وCSS الأربعة المشار إليها مباشرة من `index.html` بعد الضغط بمستوى gzip 6 انتقل من ١٦١٥٨٢ إلى ١٦٣١٨٨ بايت. هذا قياس للحزمة الأولية فقط.
- نجح `just check` بعد دمج `main`. نجح `just check-rules` واختباره الذاتي و`cargo fmt --all -- --check` و`cargo clippy --workspace --all-targets -- -D warnings` و`cargo test --workspace` مع ١٩٣٢ اختبارًا. نجحت `npm run typecheck` و`npm run lint` و`npm run test` مع ٢١٧٧ اختبارًا في ٢٧٩ ملفًا و`npm run build` و`git diff --check`. لم يُشغّل `just mem` لأن التعديل في عرض النتائج والتنقل والمحرّر ولم يتغير مسار تنفيذ الاستعلام أو تخزين الصفوف.
