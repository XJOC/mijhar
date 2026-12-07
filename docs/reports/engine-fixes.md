# تقرير الإغلاق: مسار engine-fixes

الشرائح الثلاث منفّذة ومختبرة، كل منها في commit مستقل والاختبار الفاشل أولاً. **المسار لم يُدمج في main** لأن `just check` يفشل على main نفسه بسبب ملف ناقص من مسار web-errors (التفاصيل في "ما يمنع الدمج").

## ما يمنع الدمج
* `frontend/src/api/queryClient.ts` و`frontend/src/features/auth/LogoutButton.tsx` في main يستوردان `frontend/src/api/session.ts`، والملف لم يدخل أي commit. هو موجود غير متتبَّع في `../mijhar-wt/web-errors`. لذلك يفشل `npm run typecheck` على main وعلى أي فرع يدمج main.
* بعد نسخ الملف مؤقتاً إلى هذا الـworktree نجح `just check-web` كاملاً، ثم حُذفت النسخة ولم تدخل أي commit.
* المطلوب: يضيف مسار web-errors الملف إلى main. بعدها يكفي من هذا الـworktree: `git merge main`، ثم `just check`، ثم `git -C "$(git rev-parse --git-common-dir)/.." merge --ff-only track/engine-fixes`.

## ما تغيّر
* `crates/bi-engine/src/template.rs`: متغير معرّف داخل `'...'` أو `"..."` أو Backticks يُرفض برمز `template_variable_in_string`. نص فيه `{{` لا يطابق متغيراً معرّفاً يبقى كما هو، والتعليقات لا تُفحص. أربعة اختبارات جديدة.
* `crates/bi-engine/src/error.rs`: سطران فقط: الحالة `TemplateVariableInString` ورمزها.
* `crates/bi-engine/src/json.rs`: عدد صحيح خارج `±9007199254740991` يُكتب سلسلة نصية. وكذلك `DECIMAL` فيه أكثر من 15 رقماً معنوياً، والأصفار في الطرفين لا تُحسب. CSV لم يتغير.
* `crates/bi-engine/src/mysql/types.rs`: تاريخ لا يقبله `chrono` (مثل `2024-00-10`) يُكتب نصاً كما يطبعه MySQL، بدل إفشال الاستعلام. في البروتوكول الثنائي تُبنى السلسلة من أجزاء القيمة، وفي النصي تُكتب كما وصلت. التاريخ الصفري الكامل يبقى `NULL` في البروتوكولين. ثلاثة اختبارات وحدة واختبار حي.
* `crates/bi-engine/tests/fixtures/metabase-export/cards.json`: سؤال ثامن فيه `LIKE '%{{word}}%'`.
* `crates/bi-engine/tests/metabase_risk.rs`: التوقعات صارت 8 بطاقات و6 أسئلة SQL، ومنها سطر `template_variable_in_string: 1`.
* `frontend/src/i18n/ar.json`: **خارج حدود المسار، بموافقة المالك.** سطر واحد مضاف لترجمة الرمز الجديد، لأن `check-rules.sh` يرفض أي رمز بلا ترجمة.
* `docs/reports/engine-fixes.md`: هذا التقرير.

## اختبارات موجودة تغيّر توقعها
1. `json::tests::integer_extremes_keep_every_digit`: `u64::MAX` و`i64::MIN` صارا سلسلتين نصيتين بدل رقمين.
2. `json::tests::a_long_decimal_is_written_as_is` صار اسمه `a_long_decimal_is_a_string_with_every_digit`: العشري الطويل سلسلة نصية بدل رقم.
3. `mysql::types::tests::live::TYPES_ROWS` (يستعمله اختباران حيّان): `18446744073709551615` و`-1234567890123456.7891` صارا سلسلتين.
4. `tests/metabase_risk.rs`: الأعداد والنسب تغيّرت بسبب السؤال الجديد (3 من 5 صارت 4 من 6).
5. **`tests/live_executor.rs:110` (`every_type_end_to_end`) لم يُعدَّل وهو يفشل الآن.** يتوقع `18446744073709551615,-1234567890123456.7891` رقمين. الملف خارج حدود المسار (`tests/**` ملك مسار engine-explorer). التعديل المطلوب: وضع القيمتين بين علامتي تنصيص في السلسلة المتوقعة.

## نتائج الفحوص
* **`just check` بعد دمج main:** check-rules نجح، وfmt نجح، وclippy نجح، و`cargo test --workspace` نجح. **`npm run typecheck` فشل** بسبب `session.ts` الناقص في main (انظر أعلاه)، فلم يُشغَّل lint وbuild ضمنه. مع نسخة مؤقتة من الملف نجحت الثلاثة.
* **`cargo clippy -p bi-engine --all-targets --features live-db -- -D warnings`:** نجح.
* **`just test-db`:** على MySQL 8 يفشل اختبار واحد فقط: `every_type_end_to_end` (البند 5 أعلاه)، فيتوقف السكربت قبل MariaDB. مع استثناء هذا الاختبار وحده (`scripts/test-db.sh -- --skip every_type_end_to_end`) نجح كل شيء على القاعدتين: 116 في المكتبة و8 في `live_executor.rs` لكل قاعدة.
* **`just mem 5` (على macOS):** نجح: 10.1 MB بعد التشغيل، و10.3 MB بعد 100 طلب، و8.7 MB بعد 5 ثوانٍ هدوء، من حد 50 MB. الفحص لا يمر بمسار الاستعلام بعد (الخادم لا يستدعي `execute`). لم يُشغَّل على Linux.
* **حجم الكود:** الكود خارج الاختبارات تحت 350 سطراً في كل ملف: `template.rs` نحو 285، و`types.rs` نحو 217، و`json.rs` نحو 170. الملفات أطول من ذلك بسبب الاختبارات، كما كان `template.rs` قبل المسار.

## الافتراضات
1. **التاريخ غير الصالح في الاختبار الحي يأتي من `CAST` بعد `SET SESSION sql_mode = ''`،** لا من صف مخزّن. المستخدم `reader` لا يملك صلاحية إنشاء جدول، و`scripts/test-db.sh` ملك مسار engine-explorer. `CAST` يعطي نوع العمود نفسه (`DATE` و`DATETIME`) الذي يعطيه صف مخزّن، ونجح على MySQL وMariaDB.
2. **`2024-02-30` لا يمكن إنتاجه بـ`CAST` على MySQL** دون `ALLOW_INVALID_DATES` (يعطي `NULL`). الاختبار الحي يستعمل الشهر الصفري فقط، واليوم غير الموجود مغطّى باختبار وحدة.
3. **صيغة التاريخ غير الصالح:** مسافة بين التاريخ والوقت كما يطبعها MySQL، لا `T` كالتواريخ الصالحة، لأن المتصفح لا يقرأها تاريخاً في الحالتين. الكسر يُكتب بست خانات في البروتوكول الثنائي.
4. **التمييز بين البروتوكولين** في قيمة التاريخ الخام يعتمد على أول بايت: رقم ASCII في النصي، وبايت طول (4 أو 7 أو 11) في الثنائي. `sqlx` لا يكشف البروتوكول خارج الـcrate.
5. **متغير داخل نص في كتلة اختيارية سيُحذف** يُرفض أيضاً، كما يُرفض المتغير غير المعرّف هناك.

## أسئلة مفتوحة
1. الواجهة تستقبل الآن بعض الأرقام سلاسل نصية في عمود رقمي. هل يحتاج مسار web-charts أن يحوّلها للرسم، أم يعرضها كما هي؟
