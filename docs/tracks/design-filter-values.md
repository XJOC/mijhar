# المسار: design-filter-values

| | |
| --- | --- |
| المرحلة | تصميم الإصدار الثاني، مطابقة Metabase، البند 3 (الخطة 2.14) |
| الفرع | `track/design-filter-values` |
| الـworktree | `../mijhar-wt/design-filter-values` |
| يعتمد على | `main` |
| يعمل بالتوازي مع | `design-tabs` و`design-charts` و`design-builder` و`parity-census` |

## الهدف
فلتر اللوحة اليوم يحمل `multiple` و`allowed_values`: قائمة ثابتة يكتبها المدير بيده، أو حقل يكتب فيه المستخدم. في Metabase تأتي قيم الفلتر من القاعدة، فيختار المستخدم المدينة من قائمة حديثة.

المطلوب (القسم 10 من الخطة، مطابقة Metabase، البند 3): استعلام يحدده المدير للفلتر، يعمل بحدود المشروع والكاش، وتظهر نتيجته قائمة قيم. مسار تصميم بلا كود.

## ما يجب أن تحسمه الصفحة المرجعية
* **القائمة على اللوحة:**
  * شكلها وفيها بحث، للاختيار الواحد وللمتعدد.
  * قائمة طويلة (2000 قيمة): حد ما يُعرض، وما يراه المستخدم حين تُقطع.
  * القيمة والتسمية: استعلام بعمود واحد يعرض القيمة كما هي، وبعمودين يعرض التسمية ويرسل القيمة (رقم المدينة واسمها).
  * حالات القائمة نفسها: تحميل، وفارغة، وخطأ مع إعادة، وقيمة في الرابط لم تعد في القائمة.
  * حداثة القائمة: هل يُعرض وقتها، وهل لها زر تحديث.
* **مصدر القيم في محرر اللوحة:** ثلاثة مصادر: يكتبها المستخدم، أو قائمة ثابتة (كما اليوم)، أو من استعلام. للاستعلام: اختيار المشروع، وكتابة النص، ومعاينة القيم قبل الحفظ.
* **قاعدة SQL في المحرر وحده** (`DESIGN.md`: The Editor-Only SQL Rule): استعلام القيم نص SQL يكتبه المدير. احسم أين يُكتب دون كسر القاعدة، واقترح تعديل نصها في `filter-values.md` إن لزم.
* **فلتر يتبع فلتراً آخر** (المدن حسب المنطقة المختارة): خارج هذا التصميم. اكتبه سؤالاً مفتوحاً فقط.
* **الجوال.**

## طريقة العمل (Impeccable)
اتبع الـskill `impeccable` المثبتة في المشروع خطوة خطوة:
1. `.claude/skills/impeccable/scripts/impeccable context --target frontend/src/features/dashboards/filter-values` مرة واحدة. ثم اقرأ `PRODUCT.md` و`DESIGN.md` كاملاً، و`.claude/skills/impeccable/reference/craft-floor.md`، والصفحات `docs/design/dashboard-comp.html` و`docs/design/editor-comp.html` و`docs/design/find-comp.html` (فيها فلتر الفترة الجاهز).
2. **بحث قبل الرسم:** انظر كيف تعرض ثلاثة منتجات حالية قائمة قيم فلتر فيها بحث واختيار متعدد. اكتب روابطها وما أخذته من كل واحد في التقرير. `DESIGN.md` هو الحاكم.
3. **التخطيط تختاره أنت، لا المالك.**
   * وزّع ثلاثة تخطيطات بأمر `impeccable concept-seed --scope surface --mode operate`.
   * قارنها بما سبق وبالجوال، واختر واحداً.
   * اكتب سبب الاختيار في عقد الاتجاه وفي التقرير. لا تعرض على المالك صفحة قرار.
4. **عقد الاتجاه:** `impeccable surface-brief write frontend/src/features/dashboards/filter-values`.
5. **الصفحة المرجعية:** `docs/design/filter-values-comp.html`. كاملة وتفاعلية، بالوضعين وبالجوال، وفيها شريط "معاينة" للحالات ومعاملات رابط كما في `editor-comp.html`.
6. **الفحص:**
   * الصور في `.impeccable/review/`، بحجم الشاشة لا الصفحة كاملة، بعد تحميل الخط، بالمقاسين 1440x900 و390x844.
   * `impeccable detect --json docs/design/filter-values-comp.html` بلا نتائج.
   * مراجعة `impeccable-finish-reviewer` حتى حكم `ship`.
   * خادم الصفحة إن لزم: `python3 -m http.server 8137 --bind 127.0.0.1` من مجلد `docs/design`، وأوقفه قبل الدمج.

## الملفات المسموح تعديلها
* `docs/design/filter-values-comp.html` (جديد).
* `docs/design/filter-values.md` (جديد): القواعد المقترحة لـ`DESIGN.md` بالإنجليزية وبأسلوبه، وما يحتاجه التصميم من `filters_json` والـAPI والكاش وأداة النقل. كله اقتراح لا قرار.
* `.impeccable/surfaces/`: ملف المسار الجديد فقط.
* `docs/reports/design-filter-values.md` و`docs/reports/design-filter-values/*.png`، وكل صورة تحت 400 KB.

**الممنوع:** لا كود. لا تعديل في `DESIGN.md` ولا `PROJECT_PLAN.md` ولا `.impeccable/design.json`. لا حزمة ولا خط جديد. رموز الخطأ لا تظهر في أي مكان.

البيانات في الصفحة المرجعية تجريبية ومعلَّمة بذلك.

## شرط القبول
* حكم المراجع `ship`، والكاشف بلا نتائج. **لا تنتظر اعتماد المالك.**
* `just check` يمر، و`git status --short` فارغ قبل الدمج. ابنِ في المجلد المشترك `CARGO_TARGET_DIR="$PWD/../target"`، وقبل أول `just check` نفّذ `cargo clean -p bi-engine -p bi-store -p bi-server -p metabase-import`. مسارات أخرى تبني هناك في الوقت نفسه: إن فشل الفحص بملف ناقص في `target`، أعده.
* ادمج المسار بنفسك حسب AGENTS.md القسم و-2.
* تقرير الإغلاق في `docs/reports/design-filter-values.md` بالعربية: المراجع الثلاثة، والتخطيطات الثلاثة والذي اخترته ولماذا، وملخص القواعد المقترحة، وحاجات `filters_json` والـAPI وأداة النقل، والأسئلة المفتوحة.
