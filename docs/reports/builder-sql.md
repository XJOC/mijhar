# تقرير إغلاق المسار: builder-sql

## الخلاصة
كود بلا واجهة يبني عليه المنشئ: أنواع التعريف وطلبا الأسماء، وفحص التعريف في المتصفح بقواعد العقد، ومولّد SQL مع خريطة "أي اختيار كتب أي سطر"، وملف الحالات المشترك `cases.json` (73 حالة)، ودوال صافية يحتاجها المحرر. لا مكتبة جديدة، ولا تعديل في `crates/` أو `tools/` أو ملفات المحرر والمستعرض. لا شيء مما كتبته يُستورد من الحزمة الأولى بعد، فحجمها لم يتغير.

## ما تغيّر، ملفاً ملفاً
* `frontend/src/api/builder.ts`: `BuilderDef` وأنواع الشروط والتلخيص والتقسيم والترتيب مطابقة للعقد، وأنواع الأسماء، و`fetchLabels` (`GET /projects/:id/labels`) و`saveTableLabels` (`PUT /admin/projects/:id/labels/:table`).
* `frontend/src/api/builder.test.ts`: الطلبان بمسارهما وترميز اسم الجدول، ومثال العقد مكتوباً بالنوع (انحراف النوع يُفشل `typecheck`).
* `frontend/src/features/builder/refs.ts`: حراس أنواع المراجع (`computed` و`result` و`table`) ومقارنتها.
* `frontend/src/features/builder/issues.ts`: أنواع نتيجة الفحص (مسار المشكلة وقاعدتها).
* `frontend/src/features/builder/validateText.ts`: الحدود الرقمية للعقد، وقواعد الأسماء والقيم والتعبير (الرموز المرفوضة)، وفحص الرقم والتاريخ.
* `frontend/src/features/builder/validateCondition.ts`: قواعد كل `op` وعدد قيمه وشكلها، ورفض حقل لا يخص العملية.
* `frontend/src/features/builder/validateRefs.ts`: الجداول والربط و`from` قبل ربطه والمحسوبة و`as` الفريدة والترتيب والأعمدة، و`questionTables`.
* `frontend/src/features/builder/validate.ts`: `validateBuilderDef` تجمع الفحوص والحدود وحجم 64 KB.
* `frontend/src/features/builder/validate.test.ts`: 35 اختباراً لكل فئة قواعد.
* `frontend/src/features/builder/sqlText.ts`: الاقتباس بـ`` ` `` و`'`، وتعبير العمود (محسوب بين قوسين، وداخل الدالة بلا قوسين)، وتعابير التقسيم الزمني وبداية الفترة.
* `frontend/src/features/builder/conditionSql.ts`: SQL كل `op` من جدول العقد، مقسوماً إلى أجزاء ثابتة وأجزاء `[[AND …]]`.
* `frontend/src/features/builder/generate.ts`: `generateSql(def)` يعيد النص وسطوره، وكل سطر مع مصدره (`table` و`join` و`condition` و`breakdown` و`measure` و`column` و`sort` و`limit`).
* `frontend/src/features/builder/generate.test.ts`: خريطة المصادر لمثال العقد، و`WHERE 1 = 1` بلا مصدر، وقوائم متعددة الأسطر، ونقاء الدالة.
* `frontend/src/features/builder/cases.json`: 73 حالة (الاسم والفلاتر المطلوبة والتعريف وSQL المتوقع حرفياً). مصدر واحد لاختبار الواجهة وأداة النقل لاحقاً.
* `frontend/src/features/builder/cases.test.ts`: يفحص كل حالة بـ`validateBuilderDef` و`filterProblems` ثم يقارن SQL حرفياً، ويتحقق أن الملف يغطي كل `op` و`bucket` و`fn` ونوعي الربط وكل وحدة في `last` بالحالتين والمحسوب في الأربعة مواضع.
* `frontend/src/features/builder/columnKind.ts` وملف اختباره: نوع الاسم في الفهرس إلى `number` أو `text` أو `date` أو `other`، و`isDecimal`.
* `frontend/src/features/builder/suggestVisual.ts` وملف اختباره: نوع الرسم المقترح وسببه، و`x` و`y` و`money` بحسب `docs/design/builder.md`.
* `frontend/src/features/builder/joinSuggestions.ts` وملف اختباره: مقترحات الربط من `relations` بالاتجاهين، كل جدول مرة، من كل جدول في السؤال.
* `frontend/src/features/builder/autoPreview.ts` وملف اختباره: حكم المعاينة التلقائية (مجموع `approx_rows` فوق مليون، أو view، أو جدول غائب)، و400 ms، و`shouldSendPreview` لمنع التكرار.
* `frontend/src/features/builder/previewSql.ts` وملف اختباره: نص المعاينة بـ`LIMIT 100` للصفوف وحدها، ونص "القيم الموجودة" بحد 200.
* `frontend/src/features/builder/labels.ts` وملف اختباره: دالة واحدة لاسم العرض (`displayName`)، وفهرس أسماء يتجاهل ما غاب من الفهرس.
* `frontend/src/features/builder/filterCheck.ts` وملف اختباره: `filterProblems` تعلّم فلتراً غاب من اللوحة أو جاء بنوع لا يقرؤه الشرط.
* `frontend/src/features/builder/valueCache.ts` وملف اختباره: كاش قوائم القيم بحد 20 عموداً، الأقدم يخرج.
* `frontend/src/features/builder/testDefs.ts` و`testSchema.ts`: تعريفان وفهرس متجر صغير للاختبارات فقط.
* `docs/reports/builder-sql.md`: هذا التقرير.

## نتائج الفحوص
* `cargo clean -p bi-engine -p bi-store -p bi-server -p metabase-import` ثم `just check` كاملاً بعد `git merge main`: نجح (خروج 0).
  * `check-rules` (الاختبار الذاتي والفحص): نجح.
  * `cargo fmt --all -- --check` و`cargo clippy --workspace --all-targets -- -D warnings`: نجحا.
  * `cargo test --workspace`: 792 اختباراً نجحت، 0 فشل.
  * `npm run typecheck` و`npm run lint`: نجحا بلا تحذيرات.
  * `npm run test`: 110 ملفاً و1058 اختباراً نجحت (منها 183 اختباراً في `features/builder`).
  * `npm run build`: نجح.
* حجم الحزمة الأولى: `index-BJ8l_yRJ.js` 269.40 kB (gzip 81.78 kB) قبل وبعد، والاسم (البصمة) نفسه، و`index-BUhweUv0.css` 66.57 kB قبل وبعد. لا يستورد أحد `features/builder` بعد.
* `just mem`: لم يُشغَّل، لأن المسار لا يمس مسار الاستعلام.

## الافتراضات والقرارات حيث سكت العقد
1. **`WHERE` بلا شروط:** حين لا شرط أبداً لا يُكتب `WHERE`. و`WHERE 1 = 1` حين توجد كتل فلاتر بلا شرط ثابت فقط، كما يفعل المترجم (`stage.rs`). العقد يقول "بلا شرط ثابت يبدأ `WHERE 1 = 1`" وهذا يحتمل قراءة أخرى، فليؤكدها المدير.
2. **`columns: []`:** يُكتب `` SELECT `orders`.* `` (الجدول الأساسي وحده، لا أعمدة الجداول المربوطة)، لأن التوليد لا يعرف الفهرس.
3. **أسطر القوائم:** كل عنصر في `SELECT` و`GROUP BY` و`ORDER BY` في سطر، والتالية تحاذي الأول بمسافات (7 و9 و9)، ليربط المحرر كل اختيار بسطره. العقد يعطي مثالاً بعنصر واحد في `GROUP BY` و`ORDER BY`، وأداة النقل تكتب القوائم في سطر واحد، فعليها أن تقارن بعد ضم الفراغات أو أن تتبع الملف.
4. **الشرط ذو الحدّين** (`on` و`between` للتاريخ و`last` و`filter_range`): كل حد في سطر `AND` مستقل، كما في مثال العقد لـ`last`. أما `filter_month` ففي كتلة واحدة لأن حديه في `[[ ]]` واحدة.
5. **`between`:** الرقم أم التاريخ يُعرف من شكل القيمتين لا من نوع العمود (التعريف لا يحمل النوع)، والفحص يرفض قيمتين من نوعين مختلفين. وكذلك `on` و`before` و`after` تقبل تاريخاً فقط، و`eq` و`gt` وإخوتهما رقماً فقط.
6. **عمود محسوب في `SELECT` بلا تلخيص:** يُكتب `(تعبيره) AS `الاسم``. وفي التقسيم بتقسيم زمني: `DATE((تعبيره))` (قوسان مضاعفان) تطبيقاً لقاعدة "بين قوسين في الشرط والتقسيم".
7. **الفحص أشد من الخادم في موضع واحد:** ترتيب بعمود (لا بـ`result`) مع وجود تلخيص يُرفض (`not_allowed`)، لأن SQL الناتج لا يعمل تحت `GROUP BY`. العقد يسمح بمرجع عمود "حين لا تلخيص" فقط، وهذا ما أنفّذه، لكنه لا يقول إن الخادم يرفض الخلاف.
8. **الفحص يتساهل في موضع:** `filter_range` يقبل `from` أو `to` بقيمة `null` كغيابها (Rust يقرأ `Option` هكذا).
9. **الأسماء:** العقد يرفض `{{` و`[[` و`]]` و`` ` ``، لكنه لا يرفض `}}`. اسم فلتر فيه `}}` يكسر الكتلة المولَّدة. لم أرفضه لئلا يرفض المتصفح ما يقبله الخادم؛ الأفضل أن يضيفه العقد إلى الخادم والمتصفح معاً.
10. **الربط المركّب:** مفتاح من عدة أعمدة يعطي مقترحاً واحداً بعموده الأول، لأن `BuilderJoin` يربط بعمود واحد.
11. **نوع الاسم في الفهرس:** `columnKind` يعدّ `year` رقماً، ولا يعدّ `bit` ولا `time` ولا `json` شيئاً (`other`). و`isDecimal` تشمل `numeric`.
12. **حارس الاسم في الفحص:** الطول يُعدّ بالأحرف (code points) كما يعدّها Rust، لا بوحدات UTF-16.

## أسئلة مفتوحة
* القراءتان في البند 1 و3 أعلاه: أقرب إلى المترجم أم إلى نص العقد؟ ملف `cases.json` هو ما يحسم، فإن اختلف المدير عدّل الحالات والمولّد معاً.
* جدولة المعاينة (400 ms، وطلب واحد في كل لحظة، وانتظار التغيير أثناء التشغيل) تحتاج حالة وزمناً، فهي للمحرر لا لهذا المسار. وضعت فيه الثابت `AUTO_PREVIEW_DELAY_MS` و`shouldSendPreview` فقط.
* نصوص الأخطاء (رموز `IssueRule`) لا ترجمة لها بعد في `ar.json` و`en.json`، لأن ملفات الترجمة خارج حدود هذا المسار. مسار المحرر يضيفها مع الواجهة.
