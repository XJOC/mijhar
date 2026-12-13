# تنفيذ تصميم «الواضح» للوحة مجهر

14 ديسمبر 2026 · المسار `track/clear-board`

## النتيجة

المقاس يخص البطاقة. من قائمة «…» ثم «ترتيب البطاقات» يختار صاحب صلاحية البناء الربع أو الثلث أو النصف أو الثلثين أو ثلاثة أرباع أو كامل العرض. تظهر المعاينة فوراً. عند اختلاف عروض المؤشرات يطبّق «توحيد عرض المؤشرات» مقاس المؤشر المختار على مؤشرات التبويب الحالي، بما فيها التقدم والعدّاد. التراجع يعكس هذه الخطوة دفعة واحدة. تظل المقاسات الدقيقة متاحة بالسحب أو بالأسهم مع Shift.

اختيار الربع يتيح أربع بطاقات متساوية في صف، والثلث يتيح ثلاثاً. على الجوال واللوحة التي يقل عرضها المتاح عن 720 بكسل ينتقل المؤشر الصغير إلى نصف الصف وتنتقل الرسوم إلى صفوف كاملة. العرض الضيق لا يحفظ أي تغيير. بقيت المفضلة وشجرة المشاريع والمجلدات واللوحات ومدخل القواعد المستقل حسب الصلاحيات. كذلك بقي اختيار المؤسسة بين البطاقات المتلاصقة والمتباعدة.

## ما تغيّر

- `DESIGN.md` وثّق النسب الست وأدوات الترتيب وشكل اللوحة والتنقّل.
- `PROJECT_PLAN.md` ثبّت قرار المالك وترحيل التخزين وأمثلة واجهة البرمجة والسلوك على الشاشات الضيقة.
- `crates/bi-server/src/routes/admin/arrangement.rs` نقل اختبار تجاوز الحافة إلى العمود 24.
- `crates/bi-server/src/routes/admin/widgets/tests.rs` تحقّق من رفض عرض 25 عند حفظ بطاقة.
- `crates/bi-server/src/routes/build_tests/cards.rs` حدّث اختبار إنشاء عنوان القسم بعرض كامل.
- `crates/bi-server/src/routes/builder_card_tests.rs` أبقى اختبار التمييز بين النص والعنوان على الحدود الجديدة.
- `crates/bi-server/src/routes/export/tests.rs` تحقّق من عرض العنوان في التصدير.
- `crates/bi-server/src/routes/questions/tests/boards.rs` أبقى اختبار رفض موضع سؤال محفوظ خارج اللوحة.
- `crates/bi-server/src/routes/search/tests.rs` عدّل عيّنة البحث إلى عنوان كامل وبطاقة نصفية.
- `crates/bi-server/src/routes/text_card_tests.rs` غطّى العنوان الكامل وحالة تجاوز عرض النص.
- `crates/bi-server/src/routes/workspace/nav_tests.rs` اختبر عرض العنوان في مصغّر شجرة العمل.
- `crates/bi-store/migrations/021_board_units.sql` رحّل المقاسات والأعمدة والمفاتيح والمراجع والفهارس والمشغّل مع فحص سلامة المراجع.
- `crates/bi-store/src/repos/arrangement.rs` وحّد حدّ العرض والعمود عند فحص التداخل.
- `crates/bi-store/src/repos/widgets/write.rs` حدّث وصف نطاق المقاسات عند الكتابة.
- `crates/bi-store/src/widget_rules.rs` جعل 24 حد العرض المشترك ومقاس العنوان.
- `crates/bi-store/tests/arrange_migration.rs` فحص الترقية وفتح القاعدة مجدداً مع الحفاظ على الفراغات والبطاقات التلقائية.
- `crates/bi-store/tests/arrangement.rs` اختبر حفظ الأثلاث ورفض التداخل دون تغيير جزئي.
- `crates/bi-store/tests/dashboard_with_tabs.rs` أبقى فحص التراجع عن إنشاء التبويبات عند تجاوز الحد.
- `crates/bi-store/tests/dashboards.rs` أبقى فحص التراجع عن إنشاء لوحة عند تجاوز الحد.
- `crates/bi-store/tests/locks.rs` حدّث بطاقة العنوان المستخدمة لاختبار الأقفال.
- `crates/bi-store/tests/migrations.rs` قارن المقاسات القديمة بمكافئاتها بعد الترحيل.
- `crates/bi-store/tests/questions_migration.rs` قارن بيانات الأسئلة بعرض مكافئ بعد الترقية.
- `crates/bi-store/tests/trash_migration.rs` فحص استمرارية بيانات المهملات مع تحويل العرض.
- `crates/bi-store/tests/tree.rs` حدّث عيّنة العنوان في شجرة المشاريع.
- `crates/bi-store/tests/widget_builder.rs` فحص بناء العنوان بالعرض الكامل.
- `crates/bi-store/tests/widget_rules.rs` غطّى أطوال العنوان وارتفاعه بقيد العرض الجديد.
- `crates/bi-store/tests/widgets.rs` اختبر الحدين وحفظ العناوين وتحويل الأنواع.
- `docs/tracks/clear-board.md` حدّد الملفات وطرق التحقق وقرار المالك.
- `frontend/src/features/browse/DashboardTile.tsx` حسّن تباعد المصغّر ووضوح اسم اللوحة.
- `frontend/src/features/browse/HomePage.tsx` وحّد حجم عنوان الرئيسية وعدد العناصر أثناء التحميل.
- `frontend/src/features/browse/HomeRecent.tsx` عرض ثلاث معاينات واسعة، واثنتين عند ضيق الشاشة وواحدة على الجوال.
- `frontend/src/features/browse/Mini.tsx` رسم المصغرات بوحدات اللوحة مع لون الهوية.
- `frontend/src/features/dashboards/DashboardHeader.tsx` نقل نسخ الرابط لقائمة من يملك الترتيب، وأبقى النسخ المباشر للمشاهد.
- `frontend/src/features/dashboards/DashboardSkeleton.test.tsx` فحص وجود الشبكة بعد شريط التحميل.
- `frontend/src/features/dashboards/DashboardTabs.test.tsx` حدّث أمثلة مقاسات التبويبات وعدد شبكات المقاطع.
- `frontend/src/features/dashboards/FilterBar.tsx` أظهر تطبيق الفلاتر عند وجود تعديل فقط.
- `frontend/src/features/dashboards/WidgetCard.tsx` ضبط الحواف والهوامش ومساحة الجداول على الهاتف.
- `frontend/src/features/dashboards/WidgetHeader.tsx` أظهر الأدوات عند التفاعل واختصر وقت آخر نتيجة مع إبقاء وصفه.
- `frontend/src/features/dashboards/arrange/ArrangeMode.tsx` ربط أمر التوحيد بحالة التبويب.
- `frontend/src/features/dashboards/arrange/ArrangePanel.tsx` جمع أدوات القياس أسفل الخريطة وأتاح توحيد عرض المؤشرات المختلفة.
- `frontend/src/features/dashboards/arrange/BoardMap.tsx` جعل الخريطة قابلة للتمرير بأهداف لمس أكبر.
- `frontend/src/features/dashboards/arrange/CardOverlay.tsx` عرض النسب العربية والإنجليزية أثناء تغيير الحجم وفوق المخطط.
- `frontend/src/features/dashboards/arrange/SizeControls.tsx` استخدم منتقي العرض المشترك مع المحرر.
- `frontend/src/features/dashboards/arrange/boardLook.tsx` حدّث شبكة المعاينة ومساحاتها المتاحة.
- `frontend/src/features/dashboards/arrange/geometry.test.ts` اختبر الحافتين وتغيير العرض في الاتجاهين.
- `frontend/src/features/dashboards/arrange/geometry.ts` وحّد حساب إحداثيات المؤشر على 24 وحدة.
- `frontend/src/features/dashboards/arrange/mounted.test.tsx` تحقّق من بقاء البطاقات أثناء تغييرات المقاس ومنها الثلث.
- `frontend/src/features/dashboards/arrange/placement.test.ts` اختبر التوزيع والتصادم والتوحيد العشوائي وأهداف اللمس.
- `frontend/src/features/dashboards/arrange/placement.ts` وحّد توزيع البطاقات واحتفظ بمواضع المجموعات اليدوية عند توحيد العرض.
- `frontend/src/features/dashboards/arrange/resize.test.ts` فحص حفظ توسيع البطاقة ونقل ما يتقاطع معها.
- `frontend/src/features/dashboards/arrange/session.test.ts` غطّى التراجع عن التوحيد وفواصل العناوين وإعادة اختيار المقاس نفسه.
- `frontend/src/features/dashboards/arrange/session.ts` مثّل التوحيد كتغيير واحد وتجنّب تغيير التخطيط عند تكرار الاختيار.
- `frontend/src/features/dashboards/arrange/useSpeaker.ts` حدّد بطاقات المؤشرات في التبويب وأعلن نتيجة التوحيد لقارئ الشاشة.
- `frontend/src/features/dashboards/arrange/words.ts` وحّد وصف المقاس على الجوال مع شبكة القراءة.
- `frontend/src/features/dashboards/charts/kpiParts.tsx` ضبط المسافة بين الرقم وعنوان المؤشر.
- `frontend/src/features/dashboards/grid.test.ts` اختبر حدود المقاسات وشبكة القراءة الضيقة.
- `frontend/src/features/dashboards/grid.ts` فعّل شبكة 24 وحدة وتوزيعاً متجاوباً مع المساحة المتاحة.
- `frontend/src/features/dashboards/units.ts` عرّف المقاسات والنسب وحدود العرض المشتركة.
- `frontend/src/features/editor/DashboardEditorTabs.test.tsx` حدّث توقّعات مقاسات البطاقات تحت التبويبات.
- `frontend/src/features/editor/PreviewBoard.tsx` حصر الجيران في التبويب الحالي ووحّد مقاسات مؤشرات الهاتف.
- `frontend/src/features/editor/SettingsColumn.tsx` أضاف خيارات النسب لمحرر بطاقات الاستعلام.
- `frontend/src/features/editor/TextEditorSettings.tsx` أضاف خيارات النسب لمحرر النص.
- `frontend/src/features/editor/TextPreview.tsx` عرض العناصر المحيطة بعنوان القسم بمقاسات الشبكة.
- `frontend/src/features/editor/WidgetRow.tsx` احترم المقاسات الدقيقة في قائمة البطاقات.
- `frontend/src/features/editor/WidthPicker.tsx` قدّم ستة عروض بأسماء وأشرطة نسبية وحالة اختيار متاحة لقارئ الشاشة.
- `frontend/src/features/editor/boardRow.test.ts` فحص الصفوف والجيران والفراغات بالوحدات الجديدة.
- `frontend/src/features/editor/boardRow.ts` حسب المعاينة بمقاسات مشتركة مع محرك الترتيب.
- `frontend/src/features/editor/cardLabels.test.ts` اختبر وصف المقاسات مع الارتفاع.
- `frontend/src/features/editor/cardLabels.ts` وحّد نص المقاس في قائمة البطاقات.
- `frontend/src/features/editor/questionInput.ts` أبقى معاينة السؤال المنفرد بعرض كامل.
- `frontend/src/features/editor/textCardInput.test.ts` تحقّق من العرض الافتراضي للنص وقيد العنوان.
- `frontend/src/features/editor/textCardInput.ts` ثبّت العرض الكامل للعناوين والنصف للنص الجديد.
- `frontend/src/features/editor/widgetInput.test.ts` فحص العرض الافتراضي للبطاقة الجديدة.
- `frontend/src/features/editor/widgetInput.ts` حافظ على النصف كمقاس بدء البطاقة.
- `frontend/src/features/editor/widgetList.ts` أزال قائمة العروض القديمة من المحرر.
- `frontend/src/features/export/pdf/cardDocument.ts` أبقى ملف البطاقة المنفردة بعرض الصفحة.
- `frontend/src/features/export/pdf/geometry.ts` وحّد مقياس عرض صفحات اللوحة مع القراءة.
- `frontend/src/features/export/pdf/plan.test.ts` اختبر الأثلاث والتقسيم بين صفحات التصدير.
- `frontend/src/features/questions/placing.ts` وضع السؤال المحفوظ بربع العرض للمؤشر ونصفه للرسم.
- `frontend/src/features/questions/savedCard.test.ts` تحقّق من مقاسات الأسئلة المحفوظة.
- `frontend/src/features/workspace/FolderBranch.tsx` ميّز اللوحة بأيقونة شبكة ضمن فروع المجلدات.
- `frontend/src/features/workspace/Sidebar.tsx` فصل مدخل قواعد البيانات وضبط تباعد الشجرة.
- `frontend/src/features/workspace/TopBar.tsx` وحّد سطح الشريط العلوي والقائمة.
- `frontend/src/features/workspace/navStyles.ts` أبرز العنصر الحالي بلون الهوية.
- `frontend/src/i18n/ar.json` أضاف النسب والتوحيد وتلميحات المقاسات بالعربية.
- `frontend/src/i18n/en.json` قابل جميع المفاتيح الجديدة بالإنجليزية.
- `frontend/src/i18n/list.test.ts` اختبر قراءة النسبة والارتفاع معاً.
- `frontend/src/i18n/list.ts` وحّد وصف النسب والعروض الدقيقة.
- `frontend/src/styles/tokens.css` عرّف حجم عنوان اللوحة وضبط حجم أرقام المؤشرات.
- `tools/metabase-import/src/convert.rs` أبقى عرض بطاقة المصدر ضمن حدود 1 إلى 24 واختبر التحويل.
- `tools/metabase-import/src/plan.rs` فحص المقاسات المحوّلة في خطة الاستيراد.
- `tools/metabase-import/src/text_cards.rs` استورد عناوين الأقسام بعرض كامل.
- `tools/metabase-import/tests/import.rs` حدّث توقّعات اختبار الاستيراد المتكامل.
- `docs/reports/clear-board.md` وثّق التغييرات ونتائج القبول وحدود التجربة.

## الفحوص

بعد دمج `main` عند `0e7c9e0f` في المسار نجح `just check` كاملاً على `d3dc57d4` في مجلد بناء مستقل. تشمل هذه النتيجة ما يلي.

| الفحص | النتيجة |
| --- | --- |
| `scripts/check-rules.sh --self-test` و`scripts/check-rules.sh` | نجحا |
| `cargo fmt --all -- --check` | نجح |
| `cargo clippy --workspace --all-targets -- -D warnings` | نجح |
| `cargo test --workspace` | نجح 1923 اختباراً دون فشل أو تجاهل لدى مشغّل الاختبارات |
| `npm run typecheck` | نجح |
| `npm run lint` | نجح |
| `npm run test` | نجح 2116 اختباراً في 272 ملفاً |
| `npm run build` | نجح |
| `git diff --check` | نجح |

حجم ملفات JavaScript وCSS المشار إليها من صفحة البداية، شاملة التحميل المسبق، كان 52 ملفاً و584719 بايت قبل العمل، أو 176626 بعد ضغط كل ملف بواسطة gzip بمستوى 6. بعد الدمج أصبح 53 ملفاً و588605 بايت أو 177542 بايت مضغوطة، بزيادة 916 بايت مضغوطة. يشمل القياس تحديث تنسيق التواريخ الذي دُمج بالتوازي.

## اختبار السلوك

- على SQLite معزولة اختُبرت ترقية قاعدة سابقة ثم إعادة فتحها مرتين مع بقاء المعرّفات والتسلسل والصفوف ومواقع البطاقات والفراغات والمراجع. وحُفظت ثلاثة أثلاث متجاورة مع رفض تداخل لاحق دون تغييرات جزئية. غطّت الاختبارات استيراد المقاسات وحدود العرض والتصدير والتراجع.
- بُنيت الواجهة محلياً واستخدم Playwright مع Chromium وواجهة برمجة محاكية على عنوان محلي. شملت مصفوفة المدير الرئيسية و`/dashboards/1` ووضع الترتيب بالعربية والإنجليزية وفي المظهرين، بعروض 320 و390 و768 و1440 بكسل، مع محاكاة اللمس في العرضين الأصغر. اختُبر عدم وجود تمرير أفقي للصفحة، واختيار ثلث ثم توحيد العرض في المواضع 1 و9 و17. ظهرت مشكلة ازدحام خريطة الهاتف وقصّ عناوين الجهاز اللوحي في الجولة الأولى وعولجتا قبل القبول.
- في الهيئة المتلاصقة تحقّق الاختبار من التراجع ثم الحفظ وإعادة تحميل الرد المحاكى، ومن احتواء طلب الحفظ بطاقات تبويب واحد. على 900 بكسل أعاد إخفاء الشريط الجانبي الأثلاث بعد عرض مؤشرين في الصف. جُرّبت حالة المشاهد دون أدوات بناء أو مدخل لقواعد لا يراها، مع بقاء نسخ الرابط. تحقّق الاختبار من انفتاح المشروع ومجلده تلقائياً وظهور لوحاته ومن الانتقال إلى قائمة القواعد ثم جداول القاعدة.
- شملت المحاكاة التحميل والنتيجة الفارغة والخطأ وإعادة المحاولة، وحوار الفترة وعودة التركيز بعد الإغلاق، ونسخ عنوان التبويب، والتحجيم بالأسهم والسحب والإلغاء. تحقّق الاختبار من امتداد العناصر المؤقتة على أربعة أعمدة قبل وصول بيانات اللوحة. لقطات الاختبار خارج المستودع وتحتوي بيانات اصطناعية فقط.

## تحقق إضافي

- أُعيد `just check` بنجاح عند `52d54c6f` بعد إضافة التقرير. ثم وصلت إلى الفرع الرئيسي ملفات عرض المشروع عند `05a74ddc`، فأُعيدت مزامنة المسار.
- في تجربة منفصلة شُغّلت نسخة تطوير مجهر على عنوان محلي وقاعدة تطبيق مؤقتة ومصدر SQLite بثلاثة طلبات اصطناعية. أُنشئ مشروع ومجلد وسؤالان ولوحة وبطاقتان من أمثلة دليل `board-guide`. ظهر مجموع 125، وأعادت القراءة العرضين 6 و18. بعد الحفظ من الواجهة وإعادة التحميل أصبح العرضان 8 و16 في العمودين 1 و9.
- في لوحة ثانية أُنشئت أربعة مؤشرات، واستُعمل «توحيد عرض المؤشرات» ثم الحفظ وإعادة التحميل من الخادم. عند الثلث بدأت البطاقات عند 1 و9 و17 والرابعة في أول الصف الثاني. عند العودة إلى الربع بدأت عند 1 و7 و13 و19 في صف واحد. بقيت النتيجة 125 بعد كل إعادة تحميل. انتهت التجربة بإيقاف خادم الاختبار وإزالة قواعده المؤقتة.

## قرارات وحدود

- يجب تحديث الواجهة والخادم معاً. بعد الترقية تعبّر `width` و`col` عن وحدات من 24. للعملاء الذين يرسلون المقاسات القديمة يصبح العرض ستة أمثاله وبداية البطاقة `(col - 1) * 6 + 1`. التحويل تلقائي للبيانات المخزنة في قاعدة التطبيق عند أول تشغيل للإصدار المطوّر. يُنصح بنسخة احتياطية قبل التحديث.
- يستورد المسار عرض البطاقة من Metabase في حدود الشبكة، مع بقاء سياسة ترتيب البطاقات وتحويل ارتفاعاتها. لم تُستورد بيانات المستخدم أو تُشغَّل ترقية على قاعدته. لم يُجرّب متصفح هاتف فعلي أو اتصال بمصدر خارجي أو توليد ملف PDF بصرياً. لم يُشغّل `just mem` لأن مسار تنفيذ الاستعلام لم يتغير. لم يُبن إصدار للنشر ولم يُدفع شيء إلى مستودع بعيد.
- ظهر `frontend/public/llms.txt` على `main` أثناء التنفيذ مستخدماً الوحدات السابقة. يقع خارج حدود هذا المسار، فخُصّص له مسار مستقل `board-guide` بعد تفويض المالك. لا قرار معلّق على المالك.
