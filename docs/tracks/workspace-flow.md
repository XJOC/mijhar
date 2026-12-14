# استكمال تجربة مجهر وقراءة الرسم الدائري

طلب المالك استكمال تحسين الرئيسية والشجرة وأدوات اللوحة ومحرّر الاستعلامات وإنشاء السؤال، وأضاف مشكلة حجب أسماء الدائرة بعد خمس فئات. نحفظ ألوان مجهر وصلاحياته. لا تغيير على الخادم أو طريقة تنفيذ SQL.

## شرائح التنفيذ والملفات
تحت `frontend/src/features/`، كل شريحة مستقلة باختبارها.

- الرسم الدائري في `dashboards/charts/` ضمن `chartData.ts` و`chartData.test.ts` و`ResultChart.tsx` و`palette.ts` و`palette.test.ts` و`PieNames.tsx`. فصل عدد الأسماء عن عدد الألوان، واختبار الإجمالي واختيار فئة بعد التجميع.
- الرئيسية في `browse/HomeRecent.tsx` و`browse/HomeRecent.test.ts` و`browse/DashboardTile.tsx` و`workspace/data/grids.test.tsx` للانتقال من البطاقة إلى مجلدها أو قاعدتها.
- الشجرة في `workspace/` ضمن `ProjectsTree.tsx` و`ProjectsTree.test.tsx` و`FolderBranch.tsx` و`treeModel.ts` و`FilterField.tsx`. تُحسب المجلدات واللوحات عند تقرير ظهور التصفية، وتتاح النتائج داخل مشروع واحد.
- أدوات اللوحة في `dashboards/DashboardHeader.tsx` و`dashboards/DashboardRoles.test.tsx` و`export/ExportPanel.tsx` و`dashboards/share/SharePanel.tsx` لترتيب التعديل والتحديث والتصدير والمشاركة حسب الصلاحيات والمساحة.
- إنشاء سؤال على قاعدة البيانات الحالية في `create/NewButton.tsx` و`create/newItems.ts` و`create/newChoices.ts` و`create/newChoices.test.ts` و`editor/QuestionEditorPage.tsx` و`editor/QuestionEditorPage.test.tsx`. استعمال الجدول المفتوح في المنشئ حيث يدعمه المصدر.
- استعراض الجداول والأعمدة دون ترك SQL في `editor/` ضمن `WidgetEditor.tsx` و`QueryPanel.tsx` و`SqlTables.tsx` و`SqlTables.test.tsx` وملفي الترجمة `frontend/src/i18n/ar.json` و`frontend/src/i18n/en.json`.
- الوصول للتشغيل والصفوف على الجوال في `editor/PreviewArea.tsx` و`editor/PreviewTabs.tsx` و`editor/PreviewTabs.test.tsx` و`editor/QuestionEditor.tsx` و`editor/QuestionPreview.tsx` و`editor/CardEditor.tsx` و`editor/PreviewBoard.tsx`، على خطوتين عند الحاجة.
- توثيق القرارات في `DESIGN.md` و`docs/tracks/workspace-flow.md` و`docs/reports/workspace-flow.md`.

## التحقق
تشغيل البوابة الكاملة وتجربة Chromium على بيانات اصطناعية باللغتين والمظهرين على الحاسوب والجوال، مع فحص القيم والنقر والتشجير والصلاحيات. تبقى اللقطات خارج المستودع. الدمج المحلي فقط.
