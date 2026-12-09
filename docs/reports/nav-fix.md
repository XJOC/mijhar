# تقرير إغلاق المسار: nav-fix

## الخلاصة
خمسة نواقص من تقارير `nav-browse` و`nav-period` و`nav-store` أُغلقت. إعادة التسمية والنقل لم تعودا تُسجّلان اللوحة في "آخر ما فتحت"، ووصف اللوحة يُعدَّل من صفحة تعديل اللوحة، والمجلدات تُحرَّك للأعلى والأسفل، ولا يظهر `@day:29` ولا `@month:1` نصاً في أي شاشة أو ملف، و`scripts/mem-load.sh` يعمل من جديد. لا ترحيل ولا مكتبة جديدة.

## ما تغيّر ملفاً ملفاً
المسارات نسبة إلى جذر المستودع.

* `crates/bi-server/src/routes/dashboards.rs`: `GET /dashboards/:id?peek=1` يقرأ اللوحة بلا `note_view`. المعامل `OpenParams` بـ`deny_unknown_fields` عبر `QueryParams`، فأي قيمة غير `1` (أو `peek=` فارغة أو معامل آخر) تُرفض بـ`422 invalid_input` كبقية المعاملات.
* `crates/bi-server/src/routes/me/tests.rs`: اختبار `peeking_reads_the_dashboard_without_noting_it_and_other_values_are_refused` (فشل أولاً عند `peek=0` بـ200): الرد مطابق للقراءة العادية، و`/me/recent` فارغ بعد القراءة، والقيم `0` و`yes` وفارغة ومعها معامل ثانٍ ترد 422.
* `scripts/mem-load.sh`: حُذف `"layout":"seamed"` من جسمي إنشاء اللوحة (`DASHBOARD` و`export`).
* `frontend/src/features/dashboards/useDashboard.ts` (+ اختبار جديد): `dashboardPath` و`peekQueryKey` و`peekDashboard` و`usePeekDashboard`. القراءة السرية لها مفتاح كاش خاص تحت `['dashboards', id]`، فلا تحلّ محل فتح اللوحة وتُبطَل مع بقية اللوحات.
* `frontend/src/features/browse/useBrowseActions.ts` و`MoveDialog.tsx`: إعادة التسمية والنقل وتنبيه النقل تقرأ بـ`peek`.
* `frontend/src/features/editor/DescriptionSection.tsx` (+ اختبار) و`useSaveDashboard.ts` (جديدان): حقل "الوصف" تحت العنوان، "حفظ الوصف" أساسي حين يوجد تغيير، و"إلغاء"، وسطر الحالة (تغييرات غير محفوظة / حُفظ الوصف)، وخطأ الخادم بجانب الزر. الحفظ PUT واحد يعيد العنوان والمجلد والفلاتر المحفوظة كما هي. الوصف يظهر للمشاهد تحت العنوان كما كان (`DashboardHeader.tsx` لم يتغير).
* `frontend/src/features/editor/DashboardEditorPage.tsx` و`useFilterDrafts.ts`: القسم يوضع تحت العنوان، و`useSaveDashboard` انتقل من `useFilterDrafts.ts` إلى ملفه ليشاركه القسمان.
* `frontend/src/features/admin/projects/folderInput.ts` (+ اختبار): `moveFolder` يرقّم المجلدات بمكانها (بترتيب الخادم: `sort_order` ثم `id`) ويعيد المجلدات التي تغيّر رقمها فقط، فالتبديل يظهر ولو تساوت الأرقام كلها. لا شيء عند الطرفين. المجلد الجديد يأخذ أكبر رقم + 1 (`toNewFolder` كما كان).
* `frontend/src/features/browse/useBrowseActions.ts`: `useMoveFolder`: يقرأ مجلدات المشروع ثم `PUT /admin/folders/:id` لكل مجلد تغيّر، ثم تُعاد الشجرة.
* `frontend/src/features/browse/FolderGroup.tsx` و`ProjectMapPage.tsx` و`RowMenu.tsx`: "تحريك للأعلى" و"تحريك للأسفل" في قائمة "…" للمجلد في مجموعة وحدهما، معطّلان عند الطرف (`disabled` في `MenuItem`)، وخطأ الخادم يظهر في سطر التأكيد السفلي.
* `frontend/src/features/dashboards/periodText.ts` (+ اختبار، جديد): `dateWords` (تاريخ نسبي يصير اليوم الذي يعنيه، وغيره كما هو)، و`periodWords` ("آخر 30 يوماً (10 نوفمبر – 9 ديسمبر)" لقيمتين تطابقان فترة جاهزة)، و`findFrozenPeriod`. كلها فوق `resolveDate` و`readPeriod` و`formatSpan` و`PRESETS` الموجودة، بلا دالة تواريخ ثانية.
* `frontend/src/features/export/filterText.ts` (+ اختبار): ملخص لوحة التصدير وسطر رأس PDF: القيمتان المطابقتان لفترة جاهزة (تُعرفان بـ`findPeriod` من فلاتر اللوحة) سطر واحد باسم "الفترة"، وأي تاريخ نسبي آخر يُكتب يوماً.
* `frontend/src/features/public/frozenFilters.ts` (+ اختبار): الشرائح الثابتة في قائمة الروابط (`LinkRow.tsx`) ولوحة المشاركة، والصفحة العامة (`publicFrozenFilters`) أيضاً لأن الخادم يرد القيم كما حُفظت. الرابط لا يحمل أي فلترين فترة واحدة، فيُعرف الزوج من القيمتين: قيمة نسبية واحدة لكل منهما وتطابقان فترة جاهزة. `LinkRow.tsx` نفسه لم يتغير لأنه يمر بـ`frozenFilters`.
* `frontend/src/i18n/ar.json` و`en.json`: `editor.description_hint` و`editor.description_save` و`editor.description_saved` و`browse.move_up` و`browse.move_down`، معاً في الملفين. المفتاح `dashboards.description` الموجود (غير مستعمل) صار تسمية الحقل.
* `docs/reports/nav-fix/*.png` و`docs/reports/nav-fix.md` و`docs/progress.md`.

## الشرائح
1. **`?peek=1`:** اختبار فاشل أولاً ثم الإصلاح. لا قراءة إضافية: الكتابة في `recent_views` وحدها تُتخطّى.
2. **وصف اللوحة:** اختبار العرض ودالة الجسم أولاً.
3. **ترتيب المجلدات:** اختبارات `moveFolder` (التبديل، الأطراف، تساوي الأرقام، ترتيب الخادم).
4. **التواريخ النسبية:** اختبارات `filterText` و`frozenFilters` فشلت أولاً (ستة اختبارات) ثم نجحت.
5. **`mem-load.sh`:** شُغّل (انظر أدناه).

## نتائج الفحوص
كلها من `just check` واحد بعد `git merge main`، وانتهى بنجاح (رمز الخروج 0).
* `scripts/check-rules.sh --self-test` ثم `scripts/check-rules.sh`: نجح (`check-rules: OK`).
* `cargo fmt --all -- --check`: نجح.
* `cargo clippy --workspace --all-targets -- -D warnings`: نجح بلا تحذير.
* `cargo test --workspace`: نجح، 1263 اختباراً ولا فاشل.
* `npm run typecheck`: نجح.
* `npm run lint`: نجح (`--max-warnings 0`).
* `npm run test`: نجح، 191 ملفاً و1545 اختباراً.
* `npm run build`: نجح.
* لم يُشغَّل: `just mem` الكامل (المسار لا يمس مسار الاستعلام؛ شُغّل `mem-load.sh` وحده كما فوق) و`just test-db` (خارج `just check`).

## الفحص البصري والوظيفي
خادم على 8211 وVite على 5251، على قاعدة SQLite مؤقتة جديدة في مجلد الجلسة المؤقت، ومدير بكلمة مرور فحص خاصة، ومشروع وهمي واحد بثلاثة مجلدات وأربع لوحات (لوحة بفلتري تاريخ مقترنين وبطاقة). لا نسخة من `target/trial.db` ولا لمس لـ`target/metabase-export` ولا للخادم على 8080. اللقطات في `docs/reports/nav-fix/` بعرض 1440 و390 بعد تحميل الخطوط: حقل الوصف (`description-*` و`description-edited-*` بعد الكتابة)، وقائمة المجلد (`folder-menu-*`)، وملخص التصدير بفترة جاهزة (`export-period-*`: "الفترة آخر 30 يوماً (10 نوفمبر – 9 ديسمبر)").
جُرّب بالمتصفح: تحريك مجلد للأعلى ثم للأسفل (الترتيب يتبدل ويعود)، و"تحريك للأعلى" معطّل للمجلد الأول، وبعد إعادة تسمية من صفحة المشروع لم تُضف اللوحة إلى `GET /me/recent`.
`scripts/mem-load.sh`: شُغّل عبر `scripts/mem-check.sh` (`prepare` ثم `burst`) على ملف debug وMySQL 8.4 مؤقتة فيها `scripts/mem-seed.sql` (حاوية أنشأتها وحذفتها)، بهدوء ثانيتين وحد 2000 MB لأن `just mem` الكامل لم يُطلب. أُنشئت اللوحتان بلا `layout` وأجابت كل الفئات كما يُتوقع (216 طلباً، 110 تشغيلات للمحرك، 20 إصابة كاش)، والخروج `OK`. الأرقام (46 MB بعد الهدوء) على macOS وملف debug، فلا حكم فيها.

## الافتراضات والأسئلة المفتوحة
1. **وصف اللوحة وحده يُعدَّل في صفحة التعديل**: العنوان يبقى من إعادة التسمية في صفحات التصفح، فلم أضف حقل عنوان.
2. **تحريك المجلد يعتمد على ترتيب الخادم (`sort_order` ثم `id`)** ويرقّم المجلدات بمكانها، فقد يكتب `PUT` لأكثر من مجلدين حين كانت الأرقام متساوية. إن فشل `PUT` في الوسط بقي الترتيب نصف مغيَّر حتى إعادة تحميل الصفحة، والخطأ يظهر في سطر التأكيد.
3. **عرض الفترة في الروابط المحفوظة يُخمَّن من القيم**: قيمتان نسبيتان وحيدتان تطابقان فترة جاهزة تُدمجان ولو كانتا في فلترين غير مقترنين في اللوحة (حالة نادرة، لأن شريحة الفترة وحدها تكتب هذه القيم).
4. **التاريخ النسبي المنفرد يظهر بصيغة `YYYY-MM-DD`** (كما تظهر التواريخ الثابتة)، والفترة الجاهزة بصيغة الشريحة (يوم وشهر). التواريخ تُحسب بتاريخ المتصفح كما في الشريحة.
5. **ورقة XLSX "عن الملف"** كما كانت: الخادم يكتب التواريخ.
6. أزرار "تحريك" بلا أيقونة (لا أيقونة سهم في `icons.tsx`، وملف الأيقونات خارج ملفات المسار).
