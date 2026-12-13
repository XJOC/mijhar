# الرسوم الأربع وحفظها ونقلها

شملت الجولة اختيار الرسم في المحرر وحفظه وإعادة فتحه وعرضه في اللوحة. يحمّل المتصفح مكونات الرسم عند الحاجة. لا تغيير في مخطط قاعدة البيانات أو في SQL الذي يشغّله المستخدم. تحتفظ تقارير البريد وملف اللوحة PDF بعينة محدودة من صفوف المصدر، ويوزّع ملف البطاقة الفردية صفوف النتيجة على صفحات.

## التحقق الإضافي

- نجح ١٢ اختبارًا موجهًا لقواعد التخزين. كشفت المراجعة فرقًا في قبول أبعاد المحوري الفارغة وحدود عدد التسميات وإجراءات رأس العمود، وعولجت الحالات مع اختبارات تمنع عودتها.
- اجتازت أداة النقل ٤٥ اختبارًا موجهًا. جُرّب مسارا تصفية الحقول على ٧ حالات ونجحت المعاينة والنقل وإعادته على ٧ أسئلة اصطناعية. تبقى البطاقة جدولًا وتُذكر الملاحظة عند غموض المحاور. لم نقارن نسخة حقيقية من Metabase ببيانات الفريق.
- اجتاز الشلال منفردًا ١٦ حالة متصفح، منها طيّ ٢٢٠ خطوة. على بناء الواجهة النهائي اجتازت الأنواع الأربعة ٦٤ حالة في Chromium ببيانات SQLite مؤقتة. شملت ٤٨ رحلة إنشاء وحفظ وإعادة فتح أسئلة، و٨ بطاقات لوحة، و٨ تجارب للتحميل والفراغ والخطأ المحاكى وإعادة المحاولة. شملت العروض ٣٢٠ و٣٩٠ و١٤٤٠ بكسل بالعربية والإنجليزية والمظهرين. وصلنا للصف ٥٠٠ من ١٥٠٠ قيمة وظهر إجمالي ٣٧٦٬٠٥٠.
- مقارنة بـ `028b57ed` زاد مجموع ملفات البداية مع اللغة وعددها ٥٣ ملفًا، بعد ضغط كل ملف على حدة، من ٢٢٢٦٦٣ إلى ٢٢٤٧٣٩ بايت للعربية ومن ٢١٦٥٦٨ إلى ٢١٨٤٥٩ للإنجليزية. لا يشمل ذلك أجزاء الرسوم التي تُحمّل لاحقًا.
- في المحاولات الأولى رفض فحص القواعد أسماء المناطق داخل الكود ورفض Clippy استخراج نتائج تحضير الاختبار بلا معالجة. نُقلت أسماء المطابقة لملف بيانات وأُعيدت أخطاء دوال التجهيز إلى الاختبار، ثم أُعيدت البوابة كاملة.

## حدود الاستخدام

تتوقع الخريطة أسماء مناطق سعودية عربية، وتعرض أسماءها بلغة الواجهة. يستعمل المحوري أول قيمة لكل زوج ويظهر تنبيهًا عند التكرار. مجاميعه للجمع فقط. لم ننفذ تظليل خلايا المحوري الاختياري. لم يُختبر هاتف فعلي أو أسبوع استخدام للفريق. لا يدعم هذا العمل نقل منشئ PostgreSQL. يتطلب الرجوع بعد كتابة الأنواع الجديدة استعادة نسخة المخزن السابقة.

## الملفات

- `crates/bi-server/src/reports/rows.rs` يحتفظ التقرير المجدول بعينة صفوف محدودة من نتيجة الأنواع الأربعة ويختبر حدّها.
- `crates/bi-store/src/json_fields.rs` يعرّف حقول العرض الاختيارية ومفاتيح المجاميع.
- `crates/bi-store/src/models.rs` يضيف الأنواع الأربعة إلى تعداد البطاقات.
- `crates/bi-store/src/widget_rules.rs` يشترط أسماء محاور مميّزة ويمنع الخيارات غير المناسبة للنوع.
- `crates/bi-store/tests/rare_charts.rs` يختبر صحة خيارات العرض وحفظها.
- `crates/bi-store/tests/widget_rules.rs` يوسّع اختبارات القواعد القائمة لتشمل الأنواع الجديدة.
- `docs/tracks/charts-24.md` يسجل حدود الملفات وتقسيم العمل بين المحادثات.
- `frontend/src/api/types.ts` يطابق الأسماء وخيارات العرض مع عقد الخادم.
- `frontend/src/components/ChartTypeIcon.tsx` يرسم أيقونات الأنواع الأربعة.
- `frontend/src/features/admin/reports/CardsGroup.tsx` يبيّن صيغة عرض صفوف البطاقة في التقرير.
- `frontend/src/features/browse/miniMarks.ts` يرسم الرموز المصغّرة في قائمة التصفّح.
- `frontend/src/features/dashboards/WidgetBody.tsx` يحمّل الرسم وقت عرض البطاقة.
- `frontend/src/features/dashboards/charts/ChartSkeleton.tsx` يضيف أشكال التحميل للرسوم.
- `frontend/src/features/dashboards/charts/PivotChart.test.tsx` يختبر العناوين والمجاميع والتكرار وحدود العرض ونقر الأعمدة.
- `frontend/src/features/dashboards/charts/PivotChart.tsx` يحسب المحوري ويعرض سبب تعذّر رسمه عند الفشل.
- `frontend/src/features/dashboards/charts/PivotGrid.tsx` يرسم الرؤوس الثابتة والصفوف المرئية والمجاميع ونقر التسميات.
- `frontend/src/features/dashboards/charts/RegionChart.tsx` يعرض الخريطة وحالات التعذّر والاستبعاد.
- `frontend/src/features/dashboards/charts/RegionList.tsx` يرتّب المناطق وقيَمها ويعرض ما يتسع منها.
- `frontend/src/features/dashboards/charts/RegionTiles.tsx` يرسم خلايا المناطق الثلاث عشرة وحالات الاختيار.
- `frontend/src/features/dashboards/charts/SankeyChart.tsx` يعرض التدفق أو القائمة حسب المساحة.
- `frontend/src/features/dashboards/charts/SankeyList.tsx` يعرض قائمة التدفقات بحسب القيمة.
- `frontend/src/features/dashboards/charts/SankeyPlot.tsx` يرسم العقد والمسارات والتلميحات وإجراءات النقر.
- `frontend/src/features/dashboards/charts/WaterfallChart.tsx` يختار عرض الشلال المناسب لمساحة البطاقة.
- `frontend/src/features/dashboards/charts/WaterfallPlot.tsx` يرسم أعمدة التغيّر والوصلات والتلميحات.
- `frontend/src/features/dashboards/charts/WaterfallRows.tsx` يعرض الخطوات أفقياً في البطاقات الضيّقة.
- `frontend/src/features/dashboards/charts/axes.ts` يترك المحاور الخاصة لضوابط كل نوع.
- `frontend/src/features/dashboards/charts/pivot.ts` يفرض حدّي ٥٠٠ صف و٢٤ عمودًا على الحساب وفحص الاختيار.
- `frontend/src/features/dashboards/charts/problem.ts` يعرّف رسالة خطأ المحاور.
- `frontend/src/features/dashboards/charts/regionAliases.json` يجمع تهجئات المناطق العربية في بيانات مطابقة مستقلة عن لغة العرض.
- `frontend/src/features/dashboards/charts/regionNames.ts` يوحّد المطابقة بين محرر الرسم والخريطة.
- `frontend/src/features/dashboards/charts/regions.test.tsx` يختبر المناطق والقيم المفقودة والمكررة والربط.
- `frontend/src/features/dashboards/charts/regions.ts` يربط أسماء المناطق بالقيم ويحسب الترتيب ودرجات التظليل.
- `frontend/src/features/dashboards/charts/sankey.test.tsx` يختبر صحة المسارات والأرقام وحدود الرسم وحالات العرض.
- `frontend/src/features/dashboards/charts/sankey.ts` يحسُب التدفقات وأوزانها ونصوصها.
- `frontend/src/features/dashboards/charts/sankeyLayout.ts` يرتّب العقد ومساحات المسارات.
- `frontend/src/features/dashboards/charts/waterfall.test.tsx` يختبر المجاميع والترتيب والطي واتجاه التحسّن.
- `frontend/src/features/dashboards/charts/waterfall.ts` يحسب التغيّرات بدقة ويطوي الخطوات الزائدة.
- `frontend/src/features/dashboards/drillContext.ts` يقصر نقر رأس عمود المحوري على فتح التفاصيل.
- `frontend/src/features/dashboards/grid.ts` يضبط ارتفاع الأنواع المضافة على الهاتف.
- `frontend/src/features/editor/ColumnsGroup.tsx` يفتح ضوابط الأعمدة الجديدة.
- `frontend/src/features/editor/PreviewCard.tsx` يعرض المعاينة بإعدادات النوع المختار.
- `frontend/src/features/editor/RareColumns.tsx` يتيح اختيار الأبعاد والقيمة وخيارات المجاميع والتغيّر.
- `frontend/src/features/editor/SettingsColumn.tsx` يمرّر نتيجة التشغيل إلى المنتقي.
- `frontend/src/features/editor/TypeTiles.tsx` يعلّم أنواع الرسم الملائمة مع وصف مقروء.
- `frontend/src/features/editor/chartTypes.ts` يسجّل أسماء الرسوم في منتقي الأنواع.
- `frontend/src/features/editor/rareAxes.ts` يختار المحاور عند التبديل ويتحقق من وجودها ونوعها.
- `frontend/src/features/editor/rareColumns.test.tsx` يختبر الاقتراحات والمحاور والحفظ والحدود.
- `frontend/src/features/editor/rowsSource.ts` يضمّ الأنواع لمصدر صفوف التفاصيل.
- `frontend/src/features/editor/typeColumns.test.tsx` يتحقق من وجود الأنواع الخمسة عشر في المحرّر.
- `frontend/src/features/editor/typeConfig.test.ts` يغطي إعدادات الأنواع في اختبارات الانتقال.
- `frontend/src/features/editor/typeConfig.ts` يعزل خصائص كل نوع عند الحفظ والتبديل.
- `frontend/src/features/editor/useCardDraft.ts` يتحقق من المحاور قبل السماح بالحفظ بعد المعاينة.
- `frontend/src/features/editor/widgetInput.ts` يبدأ المحاور من النتيجة ويحافظ على الخيار المحفوظ.
- `frontend/src/features/export/pdf/cardDocument.ts` يوزّع صفوف المصدر على صفحات ملف البطاقة الفردية.
- `frontend/src/features/export/pdf/cards.test.ts` يختبر الأنواع التي تطبع جدول المصدر.
- `frontend/src/features/export/pdf/cards.ts` يستعمل عينة صفوف في ملف اللوحة ويحافظ على اتجاه العرض.
- `frontend/src/i18n/ar.json` يضيف نصوص الواجهة العربية.
- `frontend/src/i18n/en.json` يضيف نصوص الواجهة الإنجليزية.
- `scripts/metabase-export.jq` ينقل فقط حقول الرسوم المحددة من ملف التصدير.
- `tools/metabase-import/src/charts.rs` يفوّض مطابقة الأنواع الأربعة للمحوّل ويحتفظ بالجدول عند الالتباس.
- `tools/metabase-import/src/charts/rare.rs` يفحص الأبعاد والقيم والإعدادات قبل اختيار الرسم.
- `tools/metabase-import/src/charts/rare/tests.rs` يتحقق من الحقول الصريحة ومنع التحويل عند الغموض.
- `tools/metabase-import/src/export.rs` يقرأ خيارات الرسم الإضافية.
- `tools/metabase-import/src/fetch/cards.rs` يقتصر الجلب المباشر على الأشكال والحقول المدعومة ويختبرها.
- `tools/metabase-import/src/fetch/filter.rs` يربط تصفية البطاقات بمسار الجلب.
- `tools/metabase-import/src/report/parity.rs` يذكر إعدادات اللوحة التي تعذّر نقلها.
- `tools/metabase-import/src/report/questions.rs` يظهر ملاحظات النقل للأسئلة المستقلة.
- `tools/metabase-import/tests/rare_charts.rs` يختبر المعاينة والحفظ وإعادة النقل وتقرير الفقد على مخزن مؤقت.

## فحص المشروع

شُغّل الفحص بعد مزامنة `main` عند `cdcd4899` على نسخة المسار `84e33743`. أضيف هذا التقرير وحده بعد الفحص.

| الفحص | النتيجة |
| --- | --- |
| `scripts/check-rules.sh --self-test` | نجح |
| `scripts/check-rules.sh` | نجح |
| `cargo fmt --all -- --check` | نجح |
| `cargo clippy --workspace --all-targets -- -D warnings` | نجح |
| `cargo test --workspace` | نجح 1921 اختبارًا، دون تجاهل |
| `npm run typecheck` | نجح |
| `npm run lint` | نجح |
| `npm run test` | نجح 2105 اختبارًا |
| `npm run build` | نجح |
| `git diff --check` | نجح |
| `just check` | نجح بمجموع 4026 اختبارًا |

لم يتغير مسار استعلامات قواعد المشاريع، ولم تُشغّل `just mem` أو `just mem-linux` أو `just test-db` ضمن هذه المهمة.
