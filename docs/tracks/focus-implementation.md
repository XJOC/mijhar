# تنفيذ نتائج جولة مِجهَر الأولى

اعتمد المالك الإصلاحات بعد تقارير 14 ديسمبر في Focus وفوّض تحديد الملفات للمدير. هذا مسار تكامل واحد بشرائح صغيرة مستقلة، في مجلد عمل واحد وبناء Rust خاص واحد. لا نشر أو تعديل بيانات المستخدم. يعمل مسار الأداء المستقل على قياس الذاكرة والحجم.

## النطاق

- التوجيه والتوثيق في هذا الملف و`docs/reports/focus-implementation.md` و`PROJECT_PLAN.md` و`frontend/public/llms.txt`. ترجمة مشتركة في `frontend/src/i18n/{ar,en}.json` بمفاتيح منفصلة.
- تحت `frontend/src/features/` شريحة اتساق PDF في `export/pdf/runCards{,.test}.ts`، وشريحة النسب في `dashboards/charts/{chartData,pieSum,problem}{,.test}.ts` و`ChartProblemView.tsx` في المجلد نفسه. شريحة القطع في `dashboards/{CardBody,CardStates}{,.test}.tsx` و`export/pdf/cards{,.test}.ts`. شريحة الدقة تحت `dashboards/charts/` في `{BarList,ResultChart}{,.test}.tsx` و`{hbar,chartData,pivotTotals}{,.test}.ts`. ننفّذ في كل شريحة ستة ملفات كحد أقصى في الخطوة الواحدة. كل عطل له حالة تراجع.
- النقل تحت `tools/metabase-import/` في `tests/mapped_dialect.rs` ثم `src/{classify,store,projects,builder,report}.rs` ومراجع اختبارات البناء في `src/{convert,dashboard_filters,labels,plan,plan/project}.rs`. التوثيق في `docs/deploy/metabase.md`. لا نفترض توافق SQL محرك آخر ولا نوقف اللوحة السليمة.
- التجربة الأولى في `README.ar.md` و`README.md` و`docs/deploy/install.md` ثم `frontend/src/features/editor/QuestionEditorPage{,.test}.tsx` ومفاتيح الترجمة. تُشرح خطوة المشروع للمخوّل فقط.
- الواجهة للاستيراد تحت `frontend/src/features/create/` في `NewButton{,.test}.tsx` و`{newItems,newChoices}{,.test}.ts` وشريحة المعاينة في `frontend/src/features/questions/{DraftPreview.tsx,DraftPreview.test.tsx,draftValidation.ts,draftValidation.test.ts,draftApi.ts,DraftReview.tsx}` وترجمات الواجهة. نختبر تحميل نص أو ملف، مراجعة الوجهة والأسئلة، أخطاء المراجع، وإلغاء الموافقة بتغيّر النص.
- الحفظ في `crates/bi-store/migrations/022_draft_imports.sql` و`crates/bi-store/src/repos/{mod,draft_import,questions,dashboards,widgets}.rs`، وعقود المعاينة والحفظ في `crates/bi-server/src/routes/admin/{mod,draft_import,questions,dashboards,widgets}.rs` و`crates/bi-server/src/routes/admin/draft_import/{validation,tests}.rs` و`crates/bi-server/src/routes/mod.rs`. نراجع حدود كل شريحة قبل الكتابة، ونوثق أسماء الملفات النهائية في التقرير.

## القبول

المعاينة والحفظ ببيانات مصطنعة وSQLite مؤقتة. التحقق من الرفض قبل الكتابة، والتراجع عند الفشل ومنع تكرار الطلب، وتجربة المتصفح عند عرضين وباللغتين. يخضع التكامل لبوابة `just check` الكاملة بعد مزامنة main. مسار تنفيذ استعلام المستخدم لا يتغير. لا حاويات أو بناء release في هذا المسار.

### توزيع مساعدات التنفيذ بعد قراءة العقود

- تكمل شريحة أسباب رفض النقل التعديل في `tools/metabase-import/src/{field_filter,report/field_filters,mbql/refusal}.rs` باستخدام الأنواع القائمة.
- مكان كتابة السؤال الفعلي `crates/bi-store/src/repos/questions/write.rs` و`questions/mod.rs`، ونستخدم وضع البطاقة القائم دون تعديل المستودع الخاص به. يسمح اختبار الحفظ في `crates/bi-store/tests/draft_import.rs`. تُحجز الهجرة 022 لهذا المسار.
- تكتمل دقة إجماليات الأعمدة بعرض النص في `frontend/src/features/dashboards/charts/HBarChart{,.test}.tsx`، مع الحفاظ على الحساب الأصلي في المصدر حتى العرض.
- يحدّث اختبار `frontend/src/features/dashboards/drill.test.tsx` تمرير الصفوف الأصلية عند عرض إجمالي الأعمدة.
- يضيف اختبار تعداد جداول قاعدة التطبيق في `crates/bi-store/tests/db.rs` اسم جدول إيصالات الهجرة 022. تبقى المطابقة كاملة لكل الجداول.
- عند المقارنة الحيّة ظهر تقريـب قيمة كل عمود كبير على الشاشة وفي PDF رغم دقة المجموع. يكتمل الإصلاح المشترك في ملفات الأعمدة المصرح بها ومعها `frontend/src/features/dashboards/charts/readerText{,.test}.ts` و`frontend/src/features/export/pdf/bodies.ts`. تشمل التجربة نص قارئ الشاشة وملف PDF.
