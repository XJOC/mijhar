# منشئ الأسئلة والبطاقات | 14 ديسمبر 2026

## ما أصبح متاحاً

تبدأ الأسئلة والبطاقات من البحث وأسئلة يشتقها المحرر من الفهرس. الخطوات فوق النتيجة، ويمكن طيها أو فحص عيّنة لا تتجاوز عشرة صفوف من كل خطوة. يعرض الربط المفاتيح ومطابقة الصفوف واحتمال التكرار. من النتيجة يمكن تغيير الأسماء والعرض أو النقر على خلية نصية لتصفيتها أو العد حسب عمودها. تختص الأسماء بطريقة العرض. تظل المقارنات والتصدير بالبيانات الأصلية.

## التحقق

- نجح `just check` بعد مزامنة `main`. نجح اختبار قواعد المشروع الذاتي وفحص القواعد و`cargo fmt --all -- --check` و`cargo clippy --workspace --all-targets -- -D warnings` و`cargo test --workspace` (1960 اختبارًا ناجحًا). نجحت أوامر `npm run typecheck` و`npm run lint` و`npm run test` و`npm run build`. نجح 2221 اختبارًا للواجهة في 290 ملفاً. شُغّلت أيضاً مجموعة المحرر والمنشئ والجدول ونجح فيها 633 اختبارًا.
- تعثر الفحص الأول لأن أمثلة النقل مشتركة مع 73 حالة محددة. أعيدت القائمة كما هي واختُبر الربط المركب بنفس التعريف والنص في Rust وTypeScript مستقلين. نجحت اختبارات المستورد ولم يتغير عقده.
- نجح `just mem` محلياً على macOS وMySQL 8.4.13 مع 226 طلباً. بعد البدء 14.3 MB وبعد الحمل 93.2 وبعد 60 ثانية هدوء 39.2 ضمن 50 MB. لم تتوفر ذروة Linux. الوسيط 403 مللي ثانية والمئين 95 يساوي 2240.1. نُظّف بناء الإصدار. لم يُشغّل `just mem-linux` أو `just test-db` أو استيراد حي من Metabase.
- تغيرت حزمة `startup` من 455.56 إلى 455.61 kB ومن 142.97 إلى 142.98 بعد الضغط. تغير CSS المضغوط من 21.84 إلى 22.09، وحزمة العربية من 50.53 إلى 51.07. ظل ملف الدخول عند 0.41 kB مضغوطاً.
- في Chromium عبر خادم معزول، ربط 360 طلباً بالعملاء أعطى 300 مطابق و60 بلا مطابق. عُرضت عينة من المفقود، وبمفتاح ثانٍ للقناة بقي 120. تحقق حفظ السؤال وإعادة فتحه بالمفتاحين. ربط البنود أعطى 480 صفًا، وعدّ المعرّف المختلف 360. جُرّب التراجع والإعادة وحُفظت بطاقة العد على لوحة اختبار.
- حُفظت تسمية `status` «الحالة» و`active` «نشط» وعرض المعرّف باللوحة ثم أعيد فتح السؤال. صفّت الخلية المعروضة «نشط» الصف الصحيح بالاسم الأصلي، والعدّ حسب الحالة أعاد المجموعات الثلاث. فُتح شهر من الرسم وعادت المعاينة للتلخيص. نجح البحث واختيار النتيجة الوحيدة بالإدخال والبحث بلا مطابق ومحاكاة بطء تحميل الفهرس وفشله ثم إعادة المحاولة.
- راجعت المحرر عند 1440 و390 بكسلاً بالعربية والإنجليزية في الوضعين. لم تتجاوز الصفحة عرض النافذة في أي من الحالات الثماني. لم تُختبر اللمسات على هاتف فعلي. التجربة الحية بحساب مدير والاختبارات الآلية تغطي مسارات الصلاحيات.

## افتراضات وحدود

- يعمل المنشئ على MySQL وMariaDB وفق العقد القائم. عند أول ربط مع كل أعمدة الأصل دون تلخيص أو اختيار صريح تُضاف حتى ثلاثة حقول نصية وصفية إن لم تتصادم الأسماء. يمكن تغييرها. حساب الأثر بطلب المستخدم قبل الفلاتر، ويستخدم استعلامين منفصلين، فتغير البيانات بينهما قد يغير القياس.
- التراجع لتعريف السؤال فقط. ينتقي المحرر للتسمية حتى 30 قيمة من أول 200 صف مع الاحتفاظ بالتسميات السابقة. لا تسمية لقيم المعرّفات. إعدادات الجدول محدودة إجمالاً بـ200 عمود و200 قيمة و64 KiB. لا تتحول التسمية إلى تعريف عام في قاعدة البيانات.
- فتح الصفوف متاح لرسم خطي أو أعمدة أو مساحة أو دائري أو أشرطة بتجميع واحد، حتى 100 صف. الربط في هذه الدفعة يساري أو داخلي بالمساواة. الشروط بين الأعمدة متزامنة. التوسعة المعتمدة مستقلة في `builder-advanced`. لا سؤال مفتوح لدمج هذه الدفعة. لا نشر ولا ترحيل.

## الملفات

- `DESIGN.md` — تجربة التصفح والنتائج والربط وعرض الاستعلام عند الطلب.
- `PROJECT_PLAN.md` — عقد الربط متعدد المفاتيح وخيارات عرض الجدول وحدودهما.
- `crates/bi-store/src/builder/generate.rs` — توليد شروط المساواة المتزامنة في الربط.
- `crates/bi-store/src/builder/mod.rs` — تعريف الأزواج الإضافية وتوافق القراءة مع المحفوظ.
- `crates/bi-store/src/builder/validate.rs` — الحدود والتكرار وصحة أسماء المفاتيح.
- `crates/bi-store/src/json_fields.rs` — إلحاق خيارات الجدول بإعداد العرض.
- `crates/bi-store/src/lib.rs` — تصدير نوع تفضيلات العمود.
- `crates/bi-store/src/table_columns.rs` — التحقق من أسماء العرض والأحجام والتسميات والحدود.
- `crates/bi-store/src/widget_rules.rs` — تطبيق التحقق عند حفظ البطاقة والسؤال.
- `crates/bi-store/tests/builder_refs.rs` — اختبار الربط المركب والنص الناتج والمفاتيح المكررة.
- `crates/bi-store/tests/widget_rules.rs` — اختبار رفض إعدادات العرض غير الصالحة.
- `docs/reports/builder-flow.md` — حصيلة العمل والفحوص والحدود.
- `docs/tracks/builder-flow.md` — حدود المسار والدفعات وبيئة الاختبار.
- `frontend/src/api/builder.ts` — نوع مفاتيح الربط الاختيارية في المتصفح.
- `frontend/src/api/types.ts` — عقد تفضيلات الجدول في إعداد العرض.
- `frontend/src/components/ColumnResize.tsx` — مقبض تحجيم بالفأرة واللمس واللوحة مع إعادة العرض التلقائي.
- `frontend/src/components/DataTable.test.tsx` — اختبار العرض المستقل والتسميات والإخفاء.
- `frontend/src/components/DataTable.tsx` — تطبيق ترتيب العرض وتحجيم الأعمدة وتحديد المعرّفات ونقر الخلية.
- `frontend/src/components/tableColumns.ts` — تخطيط الأعمدة وترجمة قيمها مع إبقاء الأصل.
- `frontend/src/features/builder/BuilderContext.tsx` — تمرير قيم المعاينة وتعديل تعريف السؤال.
- `frontend/src/features/builder/JoinKeys.tsx` — رسم نوع الربط وتعديل أزواج الأعمدة.
- `frontend/src/features/builder/JoinPanels.tsx` — البحث في العلاقات وتغيير مفاتيح الربط ونوعه.
- `frontend/src/features/builder/JoinStats.tsx` — حساب الصفوف قبل الربط وبعده والتكرار وعينة المفقود.
- `frontend/src/features/builder/Panels.tsx` — اختيار حقول وصفية عند إضافة أول ربط وتعديل العلاقات.
- `frontend/src/features/builder/Pill.tsx` — مواءمة أزرار الاختيارات لألوان الخطوات.
- `frontend/src/features/builder/QuestionPanel.test.tsx` — تغطية البداية الجديدة والعداد والربط.
- `frontend/src/features/builder/QuestionPanel.tsx` — عرض البحث أو خطوات السؤال بحسب حالة المصدر.
- `frontend/src/features/builder/StagePreview.tsx` — لوحة مؤقتة لعينة كل خطوة مع الانتظار وإعادة المحاولة.
- `frontend/src/features/builder/StepChoices.tsx` — ربط معاينات التصفية والتلخيص وإظهار حسب.
- `frontend/src/features/builder/StepData.tsx` — صف لكل علاقة وعدّ الأعمدة والتنبيه إلى تكرار الأصل.
- `frontend/src/features/builder/StepSection.tsx` — صف مرن بعنوان وأيقونة وزر للمعاينة.
- `frontend/src/features/builder/TablePanel.tsx` — البحث المباشر بالاسمين ودعم الإدخال والأسئلة المقترحة.
- `frontend/src/features/builder/builder.css` — ألوان الصفوف وموضع النوافذ بحسب عرض الشاشة.
- `frontend/src/features/builder/generate.test.ts` — اختبار مولد الربط والتحقق من الإضافات.
- `frontend/src/features/builder/generate.ts` — إنتاج نص الربط نفسه الذي يكتبه الخادم.
- `frontend/src/features/builder/missing.ts` — كشف غياب عمود من أزواج الربط.
- `frontend/src/features/builder/stageQuery.test.ts` — اختبار عزل المعاينة واستعلامات الأثر.
- `frontend/src/features/builder/stageQuery.ts` — بناء عينة الخطوة والقياس من تعريف السؤال.
- `frontend/src/features/builder/starters.test.ts` — تغطية الأمثلة المشتقة من الفهرس.
- `frontend/src/features/builder/starters.ts` — اقتراح أسئلة مناسبة لأعمدة المصدر وعلاقاته.
- `frontend/src/features/builder/validateRefs.ts` — تدقيق الأزواج إضافياً في المتصفح.
- `frontend/src/features/dashboards/MarkTable.tsx` — تطبيق التسميات مع الاحتفاظ بالقيم الأصلية للنقر.
- `frontend/src/features/dashboards/WidgetBody.tsx` — تمرير تفضيلات الجدول إلى البطاقة.
- `frontend/src/features/editor/BuilderQueryPanel.test.tsx` — تغطية حالة الاستعلام المطوي.
- `frontend/src/features/editor/BuilderQueryPanel.tsx` — إظهار التراجع والطي والتشغيل وفصل SQL عند الطلب.
- `frontend/src/features/editor/BuilderSide.tsx` — تمرير قيم الفلاتر إلى الخطوات.
- `frontend/src/features/editor/PreviewArea.tsx` — إتاحة تخصيص الأعمدة والانتقال من الرسم إلى الصفوف.
- `frontend/src/features/editor/PreviewDrill.tsx` — تنفيذ معاينة تفاصيل النقطة والعودة إلى التلخيص.
- `frontend/src/features/editor/QuestionEditorPage.test.tsx` — اختبار ظهور اختيار القاعدة واتساع خطوات السؤال.
- `frontend/src/features/editor/SettingsColumn.tsx` — تخصيص الجانب لإعدادات العرض.
- `frontend/src/features/editor/SourceTabs.tsx` — ترتيب مصادر السؤال على الهاتف.
- `frontend/src/features/editor/TableDisplay.test.tsx` — اختبار بقاء الأسماء والترتيب عند تغير العينة.
- `frontend/src/features/editor/TableDisplay.tsx` — تحرير الاسم والقيمة والعرض والترتيب والرؤية وإجراءات الخلية.
- `frontend/src/features/editor/WidgetEditor.tsx` — وضع الخطوات فوق النتيجة ونقل اختيار القاعدة للأعلى.
- `frontend/src/features/editor/WidgetEditorPage.test.tsx` — اختبار اتساع البناء في محرر البطاقة.
- `frontend/src/features/editor/builderHistory.test.ts` — اختبار حد السجل وتفرعه بعد التراجع.
- `frontend/src/features/editor/builderHistory.ts` — الاحتفاظ بثلاثين تغييراً للتعريف.
- `frontend/src/features/editor/drillQuestion.test.ts` — اختبار الشهر الكبيس ومصدر الخلية والربط في التلخيص.
- `frontend/src/features/editor/drillQuestion.ts` — استخراج صفوف النقطة وشروط القيم الأصلية والتجميع.
- `frontend/src/features/editor/typeConfig.ts` — حفظ خيارات العرض عند انتقاء نوع الرسم.
- `frontend/src/features/editor/useBuilderCard.ts` — وصل السجل والطي بتعديلات السؤال.
- `frontend/src/i18n/ar.json` — تعريب أدوات البناء والعرض.
- `frontend/src/i18n/en.json` — مقابلات رسائل البناء والعرض بالإنجليزية.
- `tools/metabase-import/src/mbql/write/definition/columns.rs` — إنشاء الربط المستورد بلا مفاتيح إضافية.
