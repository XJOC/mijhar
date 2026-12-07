# المسار: metabase-safe-export

| | |
| --- | --- |
| المرحلة | 7 (تصدير Metabase بلا مفتاح API وبلا بيانات) |
| الفرع | `track/metabase-safe-export` |
| الـworktree | `../mijhar-wt/metabase-safe-export` |
| يعتمد على | `metabase-import` و`import-fixes` (مدموجان) |
| يعمل بالتوازي مع | أي مسار واجهة |

## الهدف
المالك لا يستطيع إصدار مفتاح API من Metabase، وقاعدته فيها بيانات حساسة لا تخرج من جهازه. `scripts/metabase-export.sh` اليوم يطلب `METABASE_API_KEY`، ويحفظ رد Metabase كاملاً، وفيه حقول إحصائية عن البيانات (`result_metadata` وما فيه من `fingerprint`: أصغر قيمة وأكبرها والمتوسط) لا يقرؤها أي من الأداتين.

المطلوب:
1. التصدير يعمل بجلسة المتصفح العادية بدل المفتاح.
2. الملفات المحفوظة تحوي فقط الحقول التي تقرؤها أداة القياس (`crates/bi-engine/examples/metabase_risk/`) وأداة النقل (`tools/metabase-import/`).

## قرارات محسومة (من المدير)
* المتغير `METABASE_SESSION` (قيمة كوكي `metabase.SESSION` من المتصفح) يُرسل في الترويسة `X-Metabase-Session`. `METABASE_API_KEY` يبقى يعمل كما هو. واحد منهما يكفي، وإن غابا معاً فخطأ واضح.
* السر يصل `curl` عبر stdin كما هو اليوم، ولا يُطبع ولا يُكتب في ملف.
* لا كلمة مرور: السكربت لا يسجّل الدخول بنفسه.
* الترشيح قائمة سماح بـ`jq`: يُحفظ ما تقرؤه الأداتان فقط، وكل حقل آخر يُحذف قبل الكتابة على القرص. الرد الخام لا يُكتب على القرص أبداً، ولا في ملف مؤقت.
* لا يُنفَّذ أي استعلام على Metabase: السكربت يطلب `card` و`dashboard` و`collection` و`dashboard/<id>` فقط، كما هو اليوم.

## الملفات المسموح تعديلها
* `scripts/metabase-export.sh`
* `scripts/metabase-export.jq` (جديد، إن كان الترشيح أوضح في ملف)
* `crates/bi-engine/tests/metabase_risk.rs` و`tools/metabase-import/tests/**`: اختبار الترشيح فقط
* `crates/bi-engine/tests/fixtures/**` و`tools/metabase-import/tests/fixtures/**`: حقول إضافية في تصدير مصنوع يدوياً
* `docs/deploy/metabase.md` (جديد): خطوات التصدير للمالك

لا تلمس كود الأداتين ولا `frontend/`. إن احتاجت الأداتان حقلاً لا تعرف قائمته إلا بتعديل كودهما، فتوقف واكتب ذلك في التقرير. لا مكتبة جديدة ولا Python: `curl` و`jq` كما هو اليوم.

## الشرائح (commit لكل شريحة، والاختبار الفاشل أولاً)

### 1. قائمة السماح
اقرأ هياكل `serde` في الأداتين واكتب القائمة منها. التصدير المصنوع يدوياً تُضاف إليه حقول حساسة مصطنعة (`result_metadata` بـ`fingerprint`، و`creator` ببريد، و`last-edit-info`)، ثم:
**اختبار:** بعد الترشيح لا يبقى أي من هذه الحقول، وأداة القياس تطبع التقرير نفسه قبل الترشيح وبعده، واختبارات النقل تمر على الملفات المرشحة.

### 2. الجلسة بدل المفتاح
`METABASE_SESSION` كما في القرارات. **اختبار بلا شبكة:** السكربت بلا أي من المتغيرين يخرج بخطأ يسمّي الاثنين.

### 3. الوثيقة
`docs/deploy/metabase.md`، قصيرة:
* من أين تؤخذ قيمة الكوكي في Chrome (أدوات المطور، Application، Cookies، `metabase.SESSION`).
* الأوامر بـ`read -s` حتى لا يدخل السر سجل الأوامر.
* ما يُحفظ وما لا يُحفظ، وأن نص SQL نفسه قد يحوي قيماً حرفية كتبها صاحب السؤال، فالمجلد `target/metabase-export` يبقى على الجهاز ولا يُرفع ولا يُلصق في محادثة.
* أن تقرير القياس أعداد ونسب فقط.

## شرط القبول
* `just check` يمر، و`git status --short` فارغ قبل الدمج.
* `shellcheck scripts/metabase-export.sh` إن كان مثبتاً؛ وإلا اذكر أنه لم يُشغَّل.
* لم يُجرَّب على Metabase حقيقي: اكتب ذلك صراحة في التقرير، ومعه نسخة Metabase التي بُنيت عليها أسماء الحقول.
* قاعدة القرص (AGENTS.md و-10): مسار سكربتات، فيبني في المجلد المشترك `CARGO_TARGET_DIR="$PWD/../target"` بعد `cargo clean -p bi-engine -p bi-store -p bi-server -p metabase-import`.
* ادمج نفسك حسب AGENTS.md القسم و-2، وتقرير الإغلاق في `docs/reports/metabase-safe-export.md`.
