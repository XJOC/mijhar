# تقرير مسار builder-explorer

## ما تغيّر (ملفاً ملفاً)
كلها تحت `frontend/src/features/explorer/` ما لم يُذكر غير ذلك.

* `labelsQuery.ts`: مفتاح React Query واحد للأسماء لكل مشروع `['projects', id, 'labels']` بكاش خمس دقائق، و`useLabels` و`useLabelIndex`. المستعرض يطلبها بالتوازي مع `/schema`. المنشئ (builder-web) يستورد `labelsQueryKey` و`useLabels` من هنا؛ الحفظ يُبطل هذا المفتاح نفسه.
* `schema.ts`: `filterTables` يبحث في الاسم المكتوب أيضاً.
* `NamePair.tsx` و`plainName.ts`: عرض الاسم والأصلي بجانبه بخط mono، ونسخته النصية لـ`<option>`. الاختيار بين الاسم والأصلي من `displayName` في `features/builder/labels.ts`، ولا دالة ثانية.
* `TablesPage.tsx` و`TablePage.tsx` و`TableView.tsx` و`TableHeader.tsx` و`SearchBar.tsx`: قائمة الجداول وعنوان صفحة الجدول وقائمة عمود البحث بالأسماء. (استُخرج `useTableShape` من `TableView` لحد 60 سطراً.)
* `labelsForm.ts`: منطق النموذج الصرف (المسودة، التقليم، حذف الفارغ، فحص التغيير).
* `LabelsPanel.tsx` و`LabelField.tsx`: النموذج نفسه، في جزء يُحمَّل عند الطلب (`LabelsPanel-*.js`).
* `LazyLabelsPanel.tsx` و`useLabelsEditing.ts`: تحميل الجزء عند الفتح، وسطر "حُفظت الأسماء" الذي يزول بعد 4 ثوانٍ.
* `TableAdminActions.tsx` و`builderLink.ts`: زر "تسمية الجدول والأعمدة" وزر "سؤال من هذا الجدول" للمدير فقط. الثاني رابط عادي إلى `/editor/new?project=<id>&table=<name>` على مشاريع `mysql` فقط (النوع من `useProjects`)، بلا استيراد من المنشئ.
* `frontend/src/i18n/ar.json` و`en.json`: مفاتيح `explorer.names_*` و`explorer.ask_from_table` باللغتين.
* اختبارات: `schema.test.ts` و`labelsQuery.test.ts` و`NamePair.test.tsx` و`plainName.test.ts` و`labelsForm.test.ts` و`builderLink.test.ts` و`LabelField.test.tsx`.
* `docs/reports/builder-explorer/*.png`: ست لقطات.

## ما يعمل
* قائمة الجداول وعنوان الصفحة وقائمة عمود البحث تعرض الاسم والأصلي بجانبه. الاسم لا يُترجم ويظهر كما كُتب في العربية والإنجليزية. فشل طلب الأسماء لا يعطّل الصفحة؛ تظهر الأسماء الأصلية.
* النموذج: حقل للجدول وحقل لكل عمود (60 حرفاً)، وحفظ واحد بـ`PUT`. يبدأ بعد وصول الأسماء المحفوظة (حتى لا يمحو حفظٌ أسماءً لم يرها)، وفيه الحالات الأربع: هيكل تحميل، خطأ مع إعادة، النموذج، وحفظ جارٍ. من نقد Impeccable طُبّق: تأكيد قبل تجاهل تعديل غير محفوظ، وتركيز الحقل الأول عند الفتح وإعادته للزر عند الإغلاق، وEnter ينقل للحقل التالي وCtrl/Cmd+Enter يحفظ، وعدّاد حروف من 50، وسطر نجاح، وأزرار 44px على الهاتف، ونص تلميح أقصر.
* الزر: مُتحقَّق منه بالمتصفح أن المشاهد (viewer) يرى الأسماء ولا يرى الزرين.

## الفحوص
* `just check` كاملاً بعد `git merge main`: نجح (check-rules وfmt وclippy وcargo test وtypecheck وlint وvitest: 131 ملفاً و1179 اختباراً، وbuild). في تشغيل سابق لنفس الحالة فشل مرة اختبار `a_name_outside_one_to_sixty_characters_fails_the_schema` في `bi-store/tests/tabs.rs` بـ"database is locked" (SQLite، تحميل متزامن من مسارات أخرى، ولا أعدّل Rust)، ونجح في ثلاث إعادات منفردة وفي التشغيل الكامل التالي.
* كاشف Impeccable على `frontend/src/features/explorer`: صفر نتائج.
* فحص بالنظر (MariaDB 11.4 على 33513، خادم debug مع `dev-login` على 8172 بقاعدة SQLite مؤقتة، Vite على 5222): اللقطات في `docs/reports/builder-explorer/` وهي `tables-ar-1440` و`table-ar-1440` و`form-ar-1440` و`form-en-1440` و`table-ar-390` و`form-ar-390`، كلها تحت 100 KB. جُرّب بالمتصفح: الفتح والتركيز، وEnter، والعدّاد، وتأكيد التجاهل، وإعادة التركيز، والحفظ بـCtrl+Enter، وسطر النجاح. لم أفحص الوضع الداكن.

## الحزمة الأولى (`index-*.js`، قبل ثم بعد)
* قبل: 63.98 kB (gzip 17.68 kB). بعد: 66.92 kB (gzip 18.52 kB). الزيادة نحو 2.9 kB من كود المستعرض نفسه (أسماء، زرّان، منطق الفتح).
* النموذج في جزء مستقل `LabelsPanel-*.js`: 5.30 kB (gzip 2.01 kB) لا يُحمَّل إلا حين يفتحه مدير.
* ملفا اللغة: `ar` من 58.59 إلى 59.54 kB، و`en` من 43.73 إلى 44.50 kB.

## ما لم يكتمل وسببه (قرار للمدير)
1. **رؤوس أعمدة الجدول تعرض الأصلي وحده.** الشريحة 1 تطلب الاسم والأصلي في رأس العمود، لكن الرؤوس يرسمها `frontend/src/components/DataTable.tsx` وهو خارج الملفات المسموحة لهذا المسار، فلم أعدّله. التغيير اللازم صغير: خاصية اختيارية في `DataTable`، مثلاً `columnHeader?: (name: string) => ReactNode`، تُستعمل في `TableHead` بدل `name` (في `SortButton` وفي الرأس الثابت، وتبقى `title` و`aria-sort` على الاسم الأصلي). بعدها في `TableView` سطر واحد يمرر `<NamePair name={displayName(columnLabel(labels, table.name, column), column)} />`. الأسماء تظهر الآن في النموذج وفي قائمة عمود البحث فقط.
2. **المسار `/editor/new` لا يعمل بعد على `main`**: زر "سؤال من هذا الجدول" رابط إلى صفحة يبنيها builder-web؛ إلى أن يُدمج يصل المدير إلى "غير موجود". هذا متوقع.

## افتراضات وأسئلة مفتوحة
* مفتاح الأسماء مصدّر من `features/explorer/labelsQuery.ts`؛ إن فضّل builder-web مكاناً آخر فالمهم أن يبقى المفتاح نفسه.
* الزر يعتمد على `GET /admin/projects` (مخبّأ) لمعرفة نوع المشروع، لأنه لا يوجد مصدر آخر للنوع. لا زر ما لم يصل الجواب.
* الحفظ يستبدل أسماء الجدول كلها كما في العقد، فاسم لعمود لم يعد في الفهرس يسقط عند أول حفظ.
* من نقد التصميم تركتها مفتوحة (أولوية أدنى): نموذج جانبي أو ورقة سفلية على الهاتف بدل لوحة فوق الجدول (DESIGN "Panels and sheets")، وتخطيط بعمودين للجداول العريضة، ومدخل لتسمية الجداول من قائمة الجداول، ونقل رابط "كل الجداول" إلى مسار تنقل، وتخطيط أزرار الرأس على الهاتف (ثلاثة أسطر).
