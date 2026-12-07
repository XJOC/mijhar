# تقرير إغلاق: web-format

ثلاثة قرارات الخطة 2.8 نُفذت: فاصل الآلاف في كل رقم معروض، ورمز الريال لأعمدة `visual_config.money`، ولوحة ألوان ثابتة للرسوم متعددة السلاسل مع "أخرى".

## ما تغيّر

### الخادم (الشريحة 1)
* `crates/bi-store/src/json_fields.rs`: حقل `money: Vec<String>` في `VisualConfig` بـ`#[serde(default)]`، فالبطاقة المحفوظة بلا الحقل تُقرأ بقائمة فارغة.
* `crates/bi-server/src/routes/admin/widgets.rs`: `money_is_valid` ترفض الاسم الفارغ والمكرر بـ`422 invalid_input` في الإنشاء والتعديل. الاختبارات: حفظ وقراءة بقيمة عبر الـAPI، و`422` لاسم من مسافات ولاسم مكرر.
* `crates/bi-store/tests/widgets.rs`: حفظ وقراءة بقيمة `money`، وقراءة JSON قديم بلا `money`.
* `crates/bi-server/src/test_support.rs` و`crates/bi-store/tests/dashboards.rs` و`crates/bi-store/tests/query_logs.rs` و`tools/metabase-import/src/convert.rs` و`tools/metabase-import/tests/import.rs`: **خارج قائمة المسار**. في كل منها سطر `money: vec![]` فقط، لأن إضافة حقل إلى الـstruct تكسر ترجمة كل مكان يبنيه حرفياً. لا يعمل عليها مسار آخر. المستورد من Metabase يضع قائمة فارغة، فإعدادات العملة في Metabase لا تقابل الريال.

### الأرقام (الشريحة 2)
* `frontend/src/features/dashboards/charts/format.ts`: `formatNumber` يكتب علامة الناقص الحقيقية (U+2212)، و`isIdColumn` (`id` أو `*_id`) جديدة، و`formatCell(cell, raw)` الدالة الواحدة لكل الشاشات. وأُضيفت `formatFixed` و`columnDecimals` لخانات `DECIMAL` في الرسوم (انظر الإصلاح أدناه).
* `frontend/src/components/DataTable.tsx`: الخلية الرقمية تمر بـ`formatCell`. عمود المعرّف و`keyColumns` خام، وأعمدة `money` برمز الريال. `renderCell` يستلم `raw`.
* `frontend/src/features/explorer/TableView.tsx`: يمرر المفاتيح الأساسية والأجنبية من الفهرس كـ`keyColumns`.
* `frontend/src/features/dashboards/inspector/ResultPreview.tsx`: معاينة اللوحة بالتنسيق نفسه، والمعرّفات خام.
* `frontend/src/features/dashboards/charts/format.test.ts` و`frontend/src/components/DataTable.test.tsx`: صحيح كبير، و`DECIMAL` نصي بخاناته، وسالب، وعمود معرّف ومفتاح بلا فاصل، وقيمة غير رقمية كما هي.

### الريال (الشريحة 3)
* `frontend/src/components/Riyal.tsx` (جديد): `RiyalSymbol` (المساران من ملف ساما بلا تعديل، بارتفاع 0.73em وهو ارتفاع أرقام JetBrains Mono، وبلون `currentColor`، واسمه "ريال سعودي") و`Amount` (الرمز يسار الرقم دائماً وبمسافة 0.25em، في تتابع LTR).
* `frontend/src/components/Riyal.test.tsx` (جديد): الرمز قبل الناقص، والجدول يرسمه في أعمدة `money` فقط، والمؤشر يرسمه على القيمة والسابقة.
* `frontend/src/features/dashboards/charts/KpiCard.tsx`: الرمز حين يكون أي عمود من عمودي المؤشر في `money`. الرقم الطويل يصغر ليسع خليته (`cqi`) بدل أن يُقص أوله.
* `frontend/src/features/dashboards/charts/BarList.tsx`: الرمز على القيم والمجموع.
* `frontend/src/features/dashboards/charts/tooltip.ts` و`ChartTooltip.tsx` (جديدان): تلميح HTML بدل تلميح canvas، لأن canvas لا يرسم SVG داخل نص. Chart.js يبلغ موضع المؤشر فقط، والبطاقة ترسم التلميح بالشكل نفسه (لوح مرتفع، وحد الفاصل القوي، وزاوية 6px، والانقلاب بعد 55% من العرض).
* `frontend/src/features/dashboards/charts/tooltip.test.ts` (جديد): الموضع والانقلاب والإخفاء ومنع إعادة الرسم بلا تغيير.
* `frontend/src/features/dashboards/charts/ResultChart.tsx`: يرسم التلميح، ويضع الرمز وحدةً فوق المحور الصادي حين تكون كل سلاسله مبالغ.
* `frontend/src/features/dashboards/charts/chartConfig.ts`: تلميح Chart.js مطفأ ويبلغ `onTip`. وحُذف ما كان للتلميح القديم من `ChartTheme`.
* `frontend/src/features/dashboards/charts/theme.ts`: لا يقرأ ألوان التلميح القديم، ويقرأ `--color-chart-1..5`.
* `frontend/src/features/dashboards/WidgetBody.tsx` و`frontend/src/features/editor/PreviewResult.tsx`: يمرران `money` للمؤشر والجدول.
* `frontend/src/features/editor/ChartSettings.tsx`: قائمة "أعمدة المبالغ" (اختيار متعدد) من أعمدة آخر معاينة، فارغة افتراضياً، ولكل أنواع البطاقات. بلا معاينة تظهر القائمة المحفوظة نصاً.
* `frontend/src/features/editor/previewInput.ts` و`previewInput.test.ts`: `moneyColumns` و`toggleMoney`.
* `frontend/src/api/types.ts`: حقل `money` فقط.
* `frontend/src/features/editor/widgetInput.ts`: البطاقة الجديدة بـ`money: []`.
* `frontend/src/i18n/ar.json`: `money.riyal` و`widgets.money` و`widgets.money_hint` و`chart.other`.

### لوحة الألوان (الشريحة 4)
* `frontend/src/styles/tokens.css`: **خارج قائمة المسار**. خمسة متغيرات جديدة `--color-chart-1..5` للوضعين بقيم `DESIGN.md`، دون تعديل سطر موجود. ملف المسار يشترط أن تُقرأ الألوان من `tokens.css`، ولم تكن فيه.
* `frontend/src/features/dashboards/charts/palette.ts`: أُعيدت كتابتها. `plotColors` تعطي التمييز لسلسلة واحدة، وتعطي الخانات بالترتيب لأكثر منها، وتعطي `prev` للمقارنة ولـ"أخرى". حُذفت درجات التمييز القديمة.
* `frontend/src/features/dashboards/charts/chartData.ts`: السلسلة السادسة وما بعدها تُجمع في "أخرى" (مجموع كل صف، وNULL إن كانت كلها NULL)، والشريحة السادسة وما بعدها في الدائري كذلك. لكل سلسلة `money` و`decimals`، وللبيانات `other`.
* `frontend/src/features/dashboards/charts/ChartLegend.tsx`: يأخذ الألوان جاهزة.
* `frontend/src/features/dashboards/charts/palette.test.ts` و`chartData.test.ts` و`chartConfig.test.ts`: ترتيب الألوان، والجمع في "أخرى" للخطوط والدائري، وسلسلة واحدة بلون التمييز، والمقارنة بـ`prev` وبخط 1.5px.
* اختبارات أخرى عُدّلت فقط بإضافة `money: []` لأن الحقل صار إلزامياً في النوع: `barLayout.test.ts` و`grid.test.ts` و`widgetInput.test.ts` و`widgetList.test.ts`.

### إصلاح وجدته في التحقق البصري (commit مستقل)
* تلميح الرسم كان يعرض "44,906" لقيمة `DECIMAL` أصلها "44906.00"، لأن الرسم يحوّل النص إلى رقم. صار لكل سلسلة عدد خاناتها من نص العمود، ويُعرض به في التلميح وفي قائمة الأعمدة. عمود أرقام عادية (`DOUBLE`) لا يُقرَّب.
* رقم المؤشر "12,366,050.00" مع الرمز كان يُقص من أوله في خلية بعرض عمود واحد. صار يصغر ليسعها.

### الصور
* `docs/reports/web-format/*.png`: 33 صورة، أكبرها 177 KB.

## الفحوص
* `just check`: نجح كاملاً بعد آخر commit في الكود: fmt، وclippy بلا تحذير، وكل اختبارات Rust، وcheck-rules مع اختباره الذاتي، و232 اختبار vitest في 36 ملفاً، وtypecheck، وlint، وbuild. يُعاد بعد `git merge main` قبل الدمج.
* كاشف Impeccable `detect --json frontend/src`: النتيجة `[]`.
* `just mem`: لم يُشغَّل، لأن المسار لا يمس مسار الاستعلام. التنسيق في الواجهة فقط، والخادم تغيّر فيه حقل JSON واحد في SQLite.
* CSV: لم يتغير ملف تصدير (`exportCsv.ts` و`exportTable.ts` وما في الخادم)، فالأرقام فيه خام بلا فاصل ولا رمز.

## التحقق البصري
البيئة:
* MySQL 8.4 من `scripts/test-db.compose.yml` باسم compose `mijhar-format-db` على المنفذ 33151.
* فيها قاعدة `shop`: 8 مدن، و400 عميل، و9000 طلب على 90 يوماً. أعمدتها `BIGINT UNSIGNED` للمعرّف، و`DECIMAL(12,2)` للمبالغ، و`DATETIME`، وفيها مفاتيح أجنبية. المستخدم `reader` بصلاحية `SELECT` فقط.
* الخادم `--features dev-login` على `127.0.0.1:8090` مع `PUBLIC_URL=http://web-format.localhost:5183`، وVite على 5183.
* لوحة "مبيعات الربع" فيها:
  * 4 مؤشرات: مبلغ بمقارنة، ومبلغ سالب، وعدد بلا ريال، ومتوسط.
  * خط بثلاث سلاسل مبالغ.
  * دائري بثماني مدن.
  * خط بسبع مدن.
  * جدول آخر الطلبات: `id` و`customer_id` ومجموع تراكمي كبير، و`total` و`fee_margin` (سالب) مبلغان.
* الالتقاط بسكربت `puppeteer-core` مؤقت خارج المستودع على Chrome المثبت. الوضعان، والعرضان 1440x900 و390x844.

أسماء الصور:
* `board-<الوضع>-<العرض>`: اللوحة كاملة.
* `kpi` و`kpi-negative`: المؤشر.
* `chart-3-series` و`chart-7-series`: الخطان.
* `pie-other`: الدائري.
* `table`: الجدول.
* `tooltip-3-series` و`tooltip-7-series`: التلميح، عند 1440 فقط.
* `editor-money-dark-1440`: قائمة "أعمدة المبالغ" في المحرر.

ما رأيته فعلاً:
1. **المؤشر:**
   * "12,366,050.00" ومعه الرمز على يساره بمسافة، وبلون الرقم وارتفاعه.
   * "−449,550.00" والرمز يسار علامة الناقص (قاعدة ساما 4).
   * "9,000" بلا رمز، لأن العمود ليس في `money`.
   * في 390 يظهر سطر "مقابل 11,484,950.00" والرمز قبله.
2. **الجدول:**
   * `id` "100001" و`customer_id` "14" بلا فاصل.
   * المجموع التراكمي "35,016.80" ثم "594,604.80" بفاصل، ولا رمز عليه.
   * `total` و`fee_margin` بالرمز، والسالب "−24.69".
   * في 390 يظهر أول عمودين، والباقي بالتمرير الأفقي كما كان.
3. **ثلاث سلاسل:**
   * سماوي ثم برتقالي ثم أزرق بترتيب `DESIGN.md` في الوضعين، وقيم الفاتح أغمق.
   * رمز الريال فوق المحور الصادي على يسار الرسم.
   * التلميح: التاريخ، ثم كل سلسلة بلونها واسمها وقيمتها بالرمز ("285,610.00").
4. **سبع سلاسل:** خمس بالخانات الخمس، ثم "أخرى" بالرمادي (تبوك وأبها مجموعتين)، والتلميح يعرض "أخرى 49,786.40".
5. **الدائري:** خمس شرائح بالخانات، ثم "أخرى" رمادية تجمع ثلاث مدن.
6. **المحرر:** قائمة "أعمدة المبالغ" تحت المحاور، وتحتها نص "تُعرض قيمها برمز الريال السعودي".

ما لم أستطع: لم أجرّب قارئ شاشة فعلياً. الاسم "ريال سعودي" مفحوص في الـHTML فقط، والتلميح `aria-hidden` كما كان تلميح canvas. لم أصوّر الريال في المستعرض، لأن المستعرض بلا `visual_config` فلا مبالغ فيه.

## مصدر رمز الريال
* الملف `Saudi_Riyal_Symbol-2.svg` من صفحة إرشادات رمز الريال في موقع البنك المركزي السعودي (ساما): https://www.sama.gov.sa/en-US/Currency/SRS/Pages/Guideline.aspx
* الرابط المباشر للملف: https://www.sama.gov.sa/ar-sa/Currency/Documents/Saudi_Riyal_Symbol-2.svg
* دليل الاستخدام (PDF): https://www.sama.gov.sa/ar-sa/Currency/SRS/Documents/Guidelines.pdf
* القواعد المطبقة من صفحة 16 و17 في الدليل:
  1. الرمز يسار الرقم في كل اللغات.
  2. مسافة بين الرمز والرقم.
  4. يسار علامة الناقص.
  5. التناسب.
  7. ارتفاع الرمز بارتفاع النص.
  8. لا يُعكس الاتجاه.
* لم أجد في الدليل شروط ترخيص صريحة لإعادة نشر الملف. يحتاج المالك أن يتحقق من ذلك قبل الإصدار.

## الافتراضات والأسئلة المفتوحة
1. **السلسلة المقارنة:** `DESIGN.md` يقول إن المقارنة بالفترة السابقة بلون `prev` دائماً، لكنه لا يحدد كيف تُعرف. اعتمدت اسم العمود: يبدأ بـ`previous_`، مثل `previous_value` في المؤشر. لا تأخذ خانة، ولا تُجمع في "أخرى"، وخطها 1.5px.
2. **التلميح صار HTML.** هذا تغيير في البنية لا في الشكل، ومطلوب ليظهر الرمز SVG. في الخطوط يثبت التلميح أعلى الرسم بجانب الخط العمودي، وفي الدائري يكون على مركز الشريحة.
3. **رمز المحور وحدة واحدة فوقه**، لا رمز على كل قيمة، ويظهر فقط حين تكون كل سلاسل الرسم مبالغ. التسميات "45 ألف" بقيت كما هي.
4. **المؤشر:** القيمة والسابقة مقياس واحد، فوجود أي من العمودين في `money` يضع الرمز على الاثنين.
5. **المعاينة في لوحة الاستعلام** (`ResultPreview`) تنسّق الأرقام وتترك المعرّفات خاماً، بلا رمز ريال، لأنها عرض تقني للنتيجة.
6. **ارتفاع الرمز 0.73em** يطابق ارتفاع أرقام JetBrains Mono. في نص بخط آخر (مثل خط الواجهة) يكون أقرب تقريب.
7. **الخط اللاتيني في الرسوم:** أسماء الأعمدة اللاتينية في الرسوم تظهر بخط اليمامة اللاتيني، وشكله قريب من serif. هذا كان قبل المسار ولم أغيّره.
8. **ملفان خارج القائمة** (`tokens.css` وstruct literals في Rust) مشروحان أعلاه.
