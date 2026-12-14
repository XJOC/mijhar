# فصل المنشئ عن SQL في مِجهَر ٢٫٧٫٠

تظل الصلاحيات في دور واحد. يختار المسؤول مستوى كل قاعدة وحدها، ويحدد المجلدات التي يبني فيها صاحب الدور. تحتفظ المنح السابقة بقدرة كتابة SQL، ولا تضاف قاعدة لأي دور تلقائيًا. في MySQL وMariaDB يفتح المستوى الأوسط المنشئ. في PostgreSQL وSQLite يتيح التصفح. يظل العمود المحسوب محتاجًا إلى مستوى «مع SQL» لأن تمثيله الحالي يحمل تعبيرًا حرًا حتى عند إنشائه بالاختيارات. يشمل ذلك المراحل الداخلية. تتطلب المسودات اليدوية ومصادر الصفوف وقيم الفلاتر المكتوبة المستوى نفسه.

## التحقق

- بدأ اختبار الترقية بخادم سابق للترحيل ومخزن محلي معزول عند الترحيل ٢٢. أضيف دور وشخص ومنحتان مصطنعتان وحُفظت نسخة من المخزن قبل تشغيل الخادم الجديد. بعد الترقية إلى ٢٣ بقيت المنحتان كاملتين، ونجح فحص SQLite السريع وفحص المفاتيح الأجنبية. نجحت اختبارات التخزين المستهدفة الأربعة عشر واختبارات البناء في الخادم وعددها ٧١. اختُبر تغيير عنوان بطاقة بمصدر صفوف محجوب دون تغيير استعلامها.
- نجحت ٦٨٩ حالة واجهة مستهدفة. في Chromium عُرضت شاشة الدور بالعربية والإنجليزية بعرض ٣٩٠ و١٤٤٠ في المظهرين، دون تجاوز عرض الصفحة أو اقتطاع الخيارات. ظهر التنبيه قبل خفض المنحة، وبقي مستويا القاعدتين بعد إعادة تحميل الصفحة. طابقت معاينة الشخص مستوى كل قاعدة ووراثة المجلد.
- دخل مستخدم تجريبي بالمنحة المقيدة عبر المتصفح. بقي خيار السؤال وغابت الكتابة اليدوية والمسودات. حُفظ سؤال تجميعي في مخزن الاختبار وأعيد فتحه في المنشئ. استُخدمت استجابة مصطنعة لمخطط جداول MySQL. جُرّب الحفظ الفعلي وعرض خطأ الاتصال، ولم تُختبر نتائج استعلام على قاعدة حية. لا اختبار على جهاز جوال فعلي أو متصفح آخر.
- أعاد `just mem` الرمز ١ في جولتين على macOS arm64 بمخصص النظام وبيانات SQLite اصطناعية. حمل `query-mix` شمل ٢٢٦ طلبًا، ووصل المحرك ١١٠ مرات، ونجحت ٢٠ إصابة للكاش من ٢٠. بالميجابايت في الجولة الأولى كانت البداية ١٤٫٥ وبعد الحمل ٩٧٫١ وبعد ٦٠ ثانية ٨٨٫٠. مع الواجهة النهائية بالتزامن مع الفحص كانت البداية ١٥٫٠ وبعد الحمل ٨٥٫٦ وبعد الهدوء ٨٥٫٤، أعلى من ٥٠ بمقدار ٣٥٫٤. تعذر قياس الذروة وفصل ذاكرة الملفات على macOS. هذا قياس تشخيصي وفق البند ١٢ من القسم ٧. لم يُشغّل `just mem-linux` لعدم توفر محرك Docker، ويبقى التحقق من حد Linux مفتوحًا. لا أساس مماثل يعزل أثر التغيير، ولا مقارنة بحمل MySQL. حُذف بناء الإصدار المحلي.
- في الجولة الأولى تجاوز ملف الأنواع حد الأسطر. أُعيد استعمال حقول المشروع في نوع القاعدة. نجح بعدها `just check` كاملًا بعد `git merge main`. نجح فحص القواعد واختباره الذاتي، و`cargo fmt --all -- --check` و`cargo clippy --workspace --all-targets -- -D warnings` و`cargo test --workspace` مع 1968 اختبارًا. نجحت `npm run typecheck` و`npm run lint` و`npm run test` مع 2246 اختبارًا و`npm run build` و`git diff --check`.
- سجّل `node scripts/perf-bundle.mjs` لحزمة الدخول المباشرة بعد gzip انتقالًا من 163989 إلى 164026 بايت. مع العربية من 215929 إلى 216047 ومع الإنجليزية من 209077 إلى 209166.
- الترقية تخص مخزن مِجهَر. يلزم الاحتفاظ بالنسخة السابقة ومفتاحها للعودة. لا نشر على خادم مستخدم ولا بيانات تشغيل في المسار. يتولى المدير رفع الفرع والوسم بعد مراجعة الدمج ومتابعة إنشاء الحزم وصور Linux. لم يُشغّل `just test-db` أو استيراد حي.

## الملفات

- `Cargo.lock` مزامنة أرقام حزم مساحة العمل الأربع.
- `Cargo.toml` تحديث رقم مِجهَر إلى ٢٫٧٫٠.
- `DESIGN.md` تحديد خيارات الدور وما يظهر في المحرر.
- `PRODUCT.md` توضيح مستويات القاعدة وعلاقتها بالمجلد.
- `PROJECT_PLAN.md` تحديث عقد المنح وبيان ما تغيّر منذ خطة الأدوار السابقة.
- `README.ar.md` شرح إعداد الدور بالعربية.
- `README.md` شرح إعداد الدور بالإنجليزية.
- `crates/bi-server/src/rbac.rs` فصل كتابة SQL عن التصفح وفحص مراحل السؤال المرئي.
- `crates/bi-server/src/rbac/locks.rs` ربط أقفال SQL بالمنحة الكاملة.
- `crates/bi-server/src/routes/admin/dashboards.rs` فحص حق كتابة استعلام قيم كل فلتر والإبقاء على المحجوب.
- `crates/bi-server/src/routes/admin/draft_import.rs` اشتراط صلاحية SQL لمسودات الاستعلامات.
- `crates/bi-server/src/routes/admin/questions.rs` استعمال قرار تحرير الاستعلام المشترك عند تعديل السؤال.
- `crates/bi-server/src/routes/admin/widgets/body.rs` حجب تعريف البطاقة المرتبط بمصدر يدوي عند حجب SQL.
- `crates/bi-server/src/routes/admin/widgets/build.rs` حفظ السؤال المرئي وصيانة مصادر البطاقات المحجوبة عند تغيير الشكل.
- `crates/bi-server/src/routes/admin/widgets/save.rs` تطبيق مستوى القاعدة عند حفظ بطاقة كسؤال.
- `crates/bi-server/src/routes/build.rs` توحيد فحص قواعد الاستعلامات ومصادر القيم.
- `crates/bi-server/src/routes/build_tests/builder_grants.rs` اختبار المنح المختلطة وحفظ السؤال ومعاينته وتغيير الدور وحفظ العنوان.
- `crates/bi-server/src/routes/build_tests/mod.rs` تسجيل اختبارات المنح.
- `crates/bi-server/src/routes/preview.rs` قبول التعريف المرئي في المعاينة وفحص استعلامات الفلاتر.
- `crates/bi-server/src/routes/questions.rs` تطبيق قواعد إظهار التعريف على السؤال المستقل.
- `crates/bi-server/src/routes/workspace.rs` إرسال علامة المستوى الأوسط في شجرة مساحة العمل.
- `crates/bi-server/src/test_support/fixtures.rs` تثبيت المستوى الكامل في بيانات الخادم الاختبارية.
- `crates/bi-server/src/test_support/roles.rs` مواءمة إنشاء منح الأدوار في الاختبارات.
- `crates/bi-store/migrations/023_builder_grants.sql` إضافة حقل المستوى مع الإبقاء على المنح السابقة.
- `crates/bi-store/src/models.rs` تمثيل المستوى في منح الدور والمستخدم.
- `crates/bi-store/src/repos/permissions.rs` قراءة المستوى مع حالة كل قاعدة للطلب.
- `crates/bi-store/src/repos/roles.rs` استرجاع مستوى المنحة وحفظه مع الدور.
- `crates/bi-store/tests/role_common/mod.rs` تحديث عينة الأدوار المشتركة.
- `crates/bi-store/tests/role_permissions.rs` اختبار كتابة المستويين وإعادة قراءتهما.
- `crates/bi-store/tests/roles_migration.rs` مواءمة اختبار ترحيل الأدوار.
- `crates/bi-store/tests/roles_only_migration.rs` التحقق من توافق منح الأدوار السابقة.
- `crates/bi-store/tests/sign_in_accounts.rs` تحديث عينة منح حسابات الدخول.
- `docs/releases/v2.7.0.md` توضيح المميزات والترقية والاستعادة باللغتين.
- `docs/tracks/builder-grants.md` تحديد نطاق التنفيذ والفحوص.
- `frontend/src/api/roleTypes.ts` تعريف المستوى الاختياري في مدخل الدور.
- `frontend/src/api/types.ts` إضافة المستوى إلى نوع قاعدة مساحة العمل.
- `frontend/src/features/admin/roles/RoleEditor.tsx` تمرير اختيار المستوى للمحرر.
- `frontend/src/features/admin/roles/SideColumn.tsx` عرض المستويات بحسب نوع القاعدة.
- `frontend/src/features/admin/roles/grants.test.ts` اختبار استعادة المستوى أثناء التحرير.
- `frontend/src/features/admin/roles/grants.ts` تمثيل المنح المقيدة ضمن القواعد المتاحة.
- `frontend/src/features/admin/roles/losses.test.ts` اختبار التنبيه عند خفض الصلاحية.
- `frontend/src/features/admin/roles/losses.ts` تسمية القواعد التي يفقد أصحاب الدور كتابة SQL عليها.
- `frontend/src/features/admin/roles/sentence.ts` شرح المنح المقيدة في ملخص الدور.
- `frontend/src/features/admin/roles/testTree.ts` مواءمة بيانات شجرة الاختبارات.
- `frontend/src/features/admin/roles/useRoleDraft.ts` تحديث المستوى في مسودة الدور.
- `frontend/src/features/admin/users/PersonAccess.test.tsx` اختبار الوصف المعروض للشخص بحسب نوع القاعدة.
- `frontend/src/features/admin/users/PersonAccess.tsx` تمييز التصفح والمنشئ والكتابة في معاينة الصلاحيات.
- `frontend/src/features/builder/BuilderContext.tsx` تمرير مستوى التأليف ضمن سياق المنشئ.
- `frontend/src/features/builder/QuestionPanel.tsx` نقل مستوى المنحة إلى خطوات السؤال.
- `frontend/src/features/builder/StepData.tsx` قصر الأعمدة المحسوبة على من يحق له كتابة SQL.
- `frontend/src/features/create/NewButton.tsx` تحديد مصادر SQL المتاحة من قائمة الإنشاء.
- `frontend/src/features/create/newChoices.test.ts` اختبار قائمة الإنشاء لصاحب المنحة المرئية.
- `frontend/src/features/create/newItems.ts` فصل عنصر السؤال عن استعلام SQL في القائمة.
- `frontend/src/features/editor/BuilderQueryPanel.test.tsx` اختبار غياب أزرار SQL وبقاء أدوات المنشئ.
- `frontend/src/features/editor/BuilderQueryPanel.tsx` عرض إرشاد المنحة وإخفاء تحرير النص وعرضه.
- `frontend/src/features/editor/BuilderSide.tsx` إيصال قيد التأليف إلى لوحة المنشئ.
- `frontend/src/features/editor/FiltersSection.tsx` مطابقة تحرير مصادر الفلاتر مع منح SQL.
- `frontend/src/features/editor/PreviewArea.tsx` مواءمة المعاينة مع مستوى المنحة.
- `frontend/src/features/editor/QuestionEditor.tsx` تقييد استعلامات قيم فلاتر السؤال.
- `frontend/src/features/editor/QuestionEditorPage.tsx` اختيار قاعدة مناسبة عند بدء استعلام يدوي.
- `frontend/src/features/editor/QuestionFilters.tsx` تمرير قيد مصدر القيم لمحرر الفلاتر.
- `frontend/src/features/editor/SourceTabs.tsx` إخفاء مصدر الصفوف اليدوي عند غياب المنحة.
- `frontend/src/features/editor/ValuesQueryEditor.tsx` قصر قواعد استعلام القيم على المنح الكاملة.
- `frontend/src/features/editor/WidgetEditor.tsx` تصفية القواعد المتاحة عند تبديل مصدر السؤال.
- `frontend/src/features/editor/cardAccess.ts` تمييز تعديل الشكل عن تعديل السؤال المرئي.
- `frontend/src/features/editor/cardPayload.test.ts` اختبار حالة السؤال المرئي والاستعلام المحجوب.
- `frontend/src/features/editor/useBuilderCard.ts` تتبع المستوى مع تغير قاعدة المحرر.
- `frontend/src/features/editor/useFilterDrafts.ts` اختيار قاعدة مناسبة لمسودة استعلام القيم.
- `frontend/src/features/workspace/data/DatabasePage.tsx` مواءمة أوامر إنشاء السؤال مع نوع القاعدة ومستواها.
- `frontend/src/i18n/ar.json` تسمية المستويات وشرح آثارها بالعربية.
- `frontend/src/i18n/en.json` تسمية المستويات وشرح آثارها بالإنجليزية.
- `docs/reports/builder-grants.md` يوثّق نتائج التحقق وحدوده.
