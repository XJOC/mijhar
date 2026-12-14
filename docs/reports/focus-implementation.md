# تنفيذ نتائج جولة مِجهَر الأولى

١٤ ديسمبر ٢٠٢٦ · نطاق التكامل المحلي `track/focus-implementation` بعد ضم `main` عند `4129c1be`. جولة الأداء يديرها مسار منفصل.

## النتيجة

- **دقة الأرقام** ‏يحاول PDF الحصول على نتيجة جديدة بعد فشل التحديث ويشرح الفشل عند تعذّرها. يختلف تجاوز حجم أول صف عن انعدام المطابقات. تُرفض القيم السالبة قبل ضم شرائح الدائرة. تحافظ قوائم الأعمدة والأعمدة الأفقية على الكسور النصية الكبيرة في المجموع وفي الأرقام التي تعرضها بجانب الأعمدة.
- **البداية الأولى** ‏توضح الأدلة ما يحتاج إليه إعداد الاتصال وكيفية اختباره، ثم إنشاء المشروع واللوحة وحفظ السؤال وإضافته. يفتح المشرف نموذج إنشاء مشروع من محرر السؤال الفارغ. يبقى فحص صلاحيات المشاهد.
- **نقل Metabase** ‏تخضع استعلامات SQL اليدوية لفحص لهجة القاعدة المربوطة. يتخطى المستورد أسئلة المنشئ وفلاتر الحقول التي تولّد SQL بصيغة MySQL إذا كانت الوجهة PostgreSQL أو SQLite، ويعرض السبب. لا يتغير المحتوى المستورد سابقًا.
- **الاستيراد** ‏من «جديد ← استيراد مسودة لوحة» يختار المستخدم القاعدة والمجلد ثم يعاين JSON وينظر في كل سؤال قبل الموافقة. لا يتصل مِجهَر بمزوّد ذكاء اصطناعي ولا يستعلم من القاعدة في المعاينة. يحفظ الأسئلة واللوحة والبطاقات في معاملة واحدة ثم يفتح اللوحة، وعندها تعمل الاستعلامات.

## التحقق

| الفحص | النتيجة |
|---|---|
| `just check` | نجح بعد مزامنة الفرع الرئيسي |
| `scripts/check-rules.sh --self-test` و`scripts/check-rules.sh` | نجحا، وأعدنا فحص القواعد بعد تعديلات نصوص الأعمدة |
| `cargo fmt --all -- --check` | نجح |
| `cargo clippy --workspace --all-targets -- -D warnings` | نجح |
| `cargo test --workspace` | نجح ١٩٣٢ اختبارًا دون تجاهل، منها ٤١٣ لاختبارات النقل |
| `npm run typecheck` و`npm run lint` | نجحا |
| `npm run test` | نجح ٢١٦٧ اختبارًا في ٢٧٧ ملفًا |
| `npm run build` | نجح |
| `git diff --check` | نجح |

عالجنا تنسيق إدراج السؤال، ومرّرنا خطأ عينة النقل عبر نتيجة الاختبار. كشف فحص إنشاء قاعدة فارغة الحاجة إلى إدراج جدول إيصالات الهجرة 022 في التعداد المتوقع. اعتمد المدير تحديث `crates/bi-store/tests/db.rs` مع استمرار المطابقة الكاملة. كشف الفحص الحي كذلك تقريب النص بجوار العمود رغم صحة المجموع. أضفنا اختبارات فشلت قبل التصحيح ثم راجعنا نص قارئ الشاشة والشاشة وتصدير PDF بعده.

### تجربة مستقلة ببيانات مصطنعة

- استخدمنا خادم مِجهَر المحلي مع قاعدة تطبيق مؤقتة ومصدر SQLite مؤقت، ومتصفح Chromium بعرضَي ٣٩٠ و١٤٤٠. تحققنا من فتح نموذج المشروع الأول بالعربية والإنجليزية. رفعنا ملف مثال الدليل بالعربية ثم لصقنا نصه بالإنجليزية. لم تنشئ المعاينة أي سؤال أو بطاقة أو لوحة. أعاد الحفظ المكرر المعرّفات نفسها وبقيت لوحة واحدة وسؤالان وبطاقتان. فحصنا اللوحة باللغتين والمظهرين عند العرضين.
- طابق تشغيل السؤالين والبطاقتين CSV وملفات Excel للبطاقات وأوراق مصنف اللوحة. الإجمالي ١٦٠ للكل، ١٢٠ للوسطى، ٤٠ للغربية، وصفر للشرقية مع صف للخبر، وصفر للمنطقة الغائبة مع جدول فارغ. تشمل العينة مرتجعًا ومبلغًا مفقودًا.
- نزّل المتصفح ملفات PDF حقيقية. عند محاكاة تعذّر تحديث البطاقات ظهر الخطأ واختفى الرقم السابق. بعد التعافي عاد ١٦٠. جرّبنا مصدرًا بحد ١٠٢٤ بايت وظهر تنبيه الصف الكبير وتنبيه الشريحة السالبة. حافظ العرض وملف PDF على القيمتين `9007199254740993.20` و`-9007199254740992.10` وبلغ مجموعهما المعروض `1.10`.
- رفض الخادم المسودة عند تغيّر السؤال أو الحساب أو فقد صلاحيات الوجهة. أثبتت اختبارات التخزين أن فشل الموضع الأخير يلغي كل السجلات وأن طلبين متزامنين يعيدان النتيجة نفسها دون تكرار. الإيصال باقٍ في المهملات وتُرفض إعادة الطلب حينها، ويُحذف الإيصال بالحذف النهائي.

## حدود الجولة

مسودة الإصدار الأول تخص مجلدًا واحدًا وقاعدة واحدة ولوحة بلا تبويبات. الحد ٢٥٦ KiB و٢٤ سؤال SQL و٢٤ فلترًا لكل قائمة و١٠٠ قيمة لكل فلتر. تفحص المعاينة المراجع والبنية والقالب وSQL، وتبقى صحة أسماء الجداول والأرقام مرتبطة بالمصدر. يظهر تحذير عن جمهور المجلد دون تعداد الأشخاص. ميزة MCP ما زالت مخططة.

لم نشغّل `just test-db` أو اختبارات حية على MySQL وMariaDB وPostgreSQL. لا تغيير في تنفيذ استعلام المشروع، ولم نشغّل `just mem` أو `just mem-linux` أو بناء إصدار. لم نستخدم حاويات ولم نعدّل بيانات المالك. لم يُنشر إصدار.

## الملفات

- `PROJECT_PLAN.md` — قرار عقد المسودة وحدودها وبصمتها ومعاملة الحفظ.
- `README.ar.md` — خطوات البداية من الاتصال إلى السؤال واللوحة، ومثال طلب ملف للمساعد.
- `README.md` — خطوات البداية واستيراد المسودة باللغة الإنجليزية.
- `crates/bi-server/src/routes/admin/dashboards.rs` — إتاحة فحص اللوحة نفسه داخل مسارات الإدارة.
- `crates/bi-server/src/routes/admin/draft_import.rs` — المعاينة والحفظ مع حد الطلب وصلاحيات الوجهة وبصمة المستخدم والمحتوى.
- `crates/bi-server/src/routes/admin/draft_import/tests.rs` — اختبارات الموجه للمعاينة والإعادة وتغيّر الصلاحيات ورفض الحقول والمسودات غير الصالحة.
- `crates/bi-server/src/routes/admin/draft_import/validation.rs` — مطابقة الأسئلة والفلاتر والمواضع وفحص القالب وSQL حسب المحرك.
- `crates/bi-server/src/routes/admin/mod.rs` — ربط المسارين وفحوص رفض المشاهد والجلسة الغائبة.
- `crates/bi-server/src/routes/admin/questions.rs` — مشاركة فحوص السؤال وفصلها عن التحقق من وجود الوجهة.
- `crates/bi-store/migrations/022_draft_imports.sql` — إيصال فريد للحفظ مرتبط بالمستخدم واللوحة ومعرّفات الأسئلة.
- `crates/bi-store/src/repos/dashboards.rs` — إتاحة إدراج اللوحة داخل معاملة الاستيراد.
- `crates/bi-store/src/repos/draft_import.rs` — معاملة واحدة للوحة والأسئلة والمواضع والإيصال مع فحص الوجهة عند الإعادة.
- `crates/bi-store/src/repos/mod.rs` — تصدير مستودع الاستيراد للخادم.
- `crates/bi-store/src/repos/questions/mod.rs` — مشاركة إدراج السؤال بين مستودعات التخزين.
- `crates/bi-store/src/repos/questions/write.rs` — إدراج السؤال مع مراعاة حد الأسئلة في المعاملة الحالية.
- `crates/bi-store/tests/db.rs` — إضافة جدول إيصالات المسودات إلى قائمة المخطط الدقيقة دون تخفيف المطابقة.
- `crates/bi-store/tests/draft_import.rs` — تزامن الطلبات وفشل الموضع الأخير والمهملات والحذف النهائي.
- `docs/deploy/install.md` — تجهيز المصدر قبل التشغيل وشرح المعرّف واختبار الاتصال من التفاصيل.
- `docs/deploy/metabase.md` — حدود تحويل المنشئ وفلاتر الحقول حسب المحرك الهدف.
- `docs/reports/focus-implementation.md` — خلاصة نتائج التنفيذ والتحقق وحدود الجولة.
- `docs/tracks/focus-implementation.md` — نطاق العمل والملفات المصرّح بها واختبارات القبول.
- `frontend/public/llms.txt` — مسودة كاملة قابلة للنسخ، وفصل أمثلة الطلبات اليدوية عن ملف الاستيراد.
- `frontend/src/features/create/NewButton.test.tsx` — تغطية ظهور الاستيراد واسم المشروع الأول.
- `frontend/src/features/create/NewButton.tsx` — تحميل حوار الاستيراد عند الطلب وتمرير الوجهات المتاحة وفتح اللوحة بعد النجاح.
- `frontend/src/features/create/newChoices.test.ts` — اختبار تعطيل المسودة عند غياب مجلد وإبقائها داخل حوار.
- `frontend/src/features/create/newItems.ts` — عنصر الاستيراد عند توافر قاعدة وتسمية المشروع الأول.
- `frontend/src/features/dashboards/CardBody.tsx` — تمرير حالة القطع إلى البطاقة التي لم يصلها أي صف.
- `frontend/src/features/dashboards/CardStates.test.tsx` — التمييز بين انعدام المطابقات وتجاوز أول صف للحد.
- `frontend/src/features/dashboards/CardStates.tsx` — شرح تجاوز الحجم دون اقتراح مسح الفلاتر.
- `frontend/src/features/dashboards/charts/BarList.tsx` — عرض إجمالي دقيق من الخلايا الأصلية.
- `frontend/src/features/dashboards/charts/HBarChart.tsx` — تنسيق مجموع الأعمدة الأفقية دون إعادة تقريبه.
- `frontend/src/features/dashboards/charts/ResultChart.test.tsx` — تغطية الإجمالي المعروض في نوعي الأعمدة.
- `frontend/src/features/dashboards/charts/ResultChart.tsx` — تمرير نتيجة الاستعلام الكاملة لمكوّن القائمة.
- `frontend/src/features/dashboards/charts/chartData.test.ts` — اختبار السالب بما فيه شريحة تلتحق بفئة أخرى.
- `frontend/src/features/dashboards/charts/chartData.ts` — رفض القيم السالبة قبل دمج شرائح الدائرة.
- `frontend/src/features/dashboards/charts/hbar.test.ts` — تبديل ترتيب القيم وفحص الكسور والأرقام النصية.
- `frontend/src/features/dashboards/charts/hbar.ts` — إعادة استخدام حساب المحوري العشري في مجموع أول سلسلة.
- `frontend/src/features/dashboards/charts/problem.ts` — ربط رفض السالب برسالة توضيحية.
- `frontend/src/features/dashboards/charts/readerText.test.ts` — التحقق من الأرقام العشرية الكبيرة في النص المنطوق.
- `frontend/src/features/dashboards/charts/readerText.ts` — استخدام النص الدقيق للقيم القصوى في وصف الأعمدة لقارئ الشاشة.
- `frontend/src/features/dashboards/drill.test.tsx` — تمرير الصفوف الأصلية عند اختبار الانتقال من الأعمدة.
- `frontend/src/features/editor/QuestionEditorPage.test.tsx` — اختبار رابط إنشاء المشروع للمشرف وبقاء قيود المشاهد.
- `frontend/src/features/editor/QuestionEditorPage.tsx` — فتح إنشاء أول مشروع من صفحة السؤال الجديد.
- `frontend/src/features/export/pdf/bodies.ts` — طباعة الخلية العشرية الأصلية بجانب العمود في PDF.
- `frontend/src/features/export/pdf/cards.test.ts` — اختبار نص البطاقة المقطوعة في PDF.
- `frontend/src/features/export/pdf/cards.ts` — شرح تجاوز أول صف لحد الحجم في PDF.
- `frontend/src/features/export/pdf/runCards.test.ts` — حالات فشل التحديث والتعافي من الخطأ أثناء التصدير.
- `frontend/src/features/export/pdf/runCards.ts` — إعادة طلب النتيجة إذا لم تكن نسخة الكاش ناجحة وساكنة وصالحة.
- `frontend/src/features/questions/DraftPreview.test.tsx` — تجربة الإدخال والمراجعة والموافقة والعودة للتعديل.
- `frontend/src/features/questions/DraftPreview.tsx` — لصق النص أو قراءة ملف محدود الحجم واختيار الوجهة وطلب المعاينة.
- `frontend/src/features/questions/DraftReview.tsx` — عرض التوزيع والفلاتر وSQL وإعدادات الرسم واشتراط فتح كل سؤال.
- `frontend/src/features/questions/draftApi.ts` — أنواع طلبات المعاينة والحفظ وإجاباتهما.
- `frontend/src/features/questions/draftValidation.test.ts` — تجربة مثال الدليل حرفيًا وحدود الحجم والعدد والمراجع والمواضع.
- `frontend/src/features/questions/draftValidation.ts` — رفض تكرار المفاتيح والتحقق المحلي من البنية وتطبيق اختيار المستخدم.
- `frontend/src/i18n/ar.json` — النصوص العربية للأخطاء والبداية والاستيراد.
- `frontend/src/i18n/en.json` — النصوص الإنجليزية للمفاتيح نفسها.
- `tools/metabase-import/src/builder.rs` — تخطّي تحويل المنشئ عند غياب دعم المحرك الهدف.
- `tools/metabase-import/src/classify.rs` — حفظ نوع المحرك وتمريره إلى فحص SQL والقالب ومنع توليد فلاتر بلهجة مختلفة.
- `tools/metabase-import/src/convert.rs` — استعمال وجهة MySQL المشتركة في اختبار التحويل.
- `tools/metabase-import/src/dashboard_filters.rs` — تحديد المحرك في عينة فلاتر اللوحة.
- `tools/metabase-import/src/field_filter.rs` — تمثيل سبب تخطي فلتر الحقل بحسب الوجهة.
- `tools/metabase-import/src/labels.rs` — تحديد المحرك في عينة التسميات.
- `tools/metabase-import/src/mbql/refusal.rs` — توضيح سبب رفض ترجمة سؤال المنشئ للمحرك المختار.
- `tools/metabase-import/src/plan.rs` — تحديث عينة الوجهة في اختبار خطة النقل.
- `tools/metabase-import/src/plan/project.rs` — تحديث عينة المحرك في اختبار مشروع النقل.
- `tools/metabase-import/src/projects.rs` — الإبقاء على محرك MySQL للربط الآلي ومشاركة إنشاء الوجهة.
- `tools/metabase-import/src/report/field_filters.rs` — ذكر المحرك وسبب التخطي في تقرير النقل.
- `tools/metabase-import/src/store.rs` — قراءة محرك القاعدة المربوطة يدويًا ورفض النوع المجهول.
- `tools/metabase-import/tests/mapped_dialect.rs` — اختبارات الربط المختلط وتجنب اللوحة الفارغة والإعادة والحفاظ على MySQL.
