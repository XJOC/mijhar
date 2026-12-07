# المسار: web-format

| | |
| --- | --- |
| المرحلة | تعديل الخطة 2.8 (الأرقام والريال وألوان الرسوم) |
| الفرع | `track/web-format` |
| الـworktree | `../mijhar-wt/web-format` |
| يعتمد على | `main` بعد commit الخطة 2.8. الشرائح 2 و3 و4 تنتظر دمج `web-fixes` |
| يعمل بالتوازي مع | `db-select` (في `bi-engine` و`bi-store/tests/db.rs` و`scripts/`)، و`web-fixes` (في `features/dashboards/` و`DataTable.tsx`) حتى يُدمج |

## الهدف
ثلاثة قرارات من المالك في الخطة 2.8: فاصل الآلاف في كل رقم معروض، ورمز الريال اختياري لكل بطاقة، ولوحة ألوان ثابتة للرسوم متعددة السلاسل. المرجع: القسم 0 (2.8) والقسم 8 (`visual_config.money`) والقسم 9 (الأرقام والريال) في `PROJECT_PLAN.md`، وفقرتا Chart Palette وNumbers في `DESIGN.md`.

## الملفات المسموح تعديلها
* `crates/bi-store/src/json_fields.rs` و`crates/bi-store/tests/widgets.rs`
* `crates/bi-server/src/routes/admin/widgets.rs` (أو موضع فحص الدخل الواحد إن كان غيره)، واختبارات `crates/bi-server/tests/**` التي تغطي البطاقات فقط
* `frontend/src/api/types.ts`: حقل `money` فقط
* `frontend/src/features/editor/**` و`frontend/src/features/dashboards/**` و`frontend/src/features/explorer/**`
* `frontend/src/components/**` و`frontend/src/assets/**`
* `frontend/src/i18n/ar.json`

لا تلمس `bi-engine` ولا `crates/bi-store/tests/db.rs` ولا `scripts/` (مسار `db-select`). لا مكتبة جديدة ولا حزمة npm.

## الشرائح (commit لكل شريحة على الأقل)

**ترتيب لازم:** `web-fixes` يعدّل `features/dashboards/` و`DataTable.tsx` الآن. نفّذ الشريحة 1 أولاً، ثم لا تبدأ الشريحة 2 قبل أن يظهر `docs/reports/web-fixes.md` في `main` (`git log main --oneline -- docs/reports/web-fixes.md`). أعد التحقق كل 15 دقيقة، وحين يظهر نفّذ `git merge main` ثم أكمل.

### 1. `visual_config.money` في الخادم
`money: Vec<String>` في `VisualConfig` بـ`#[serde(default)]`، فالبطاقات المحفوظة بلا الحقل تُقرأ كما هي. كل اسم غير فارغ وغير مكرر، وإلا `422 invalid_input`.
**اختبارات:** قراءة JSON قديم بلا `money`، وحفظ وقراءة بقيمة، و`422` لاسم فارغ ولاسم مكرر.

### 2. تنسيق الأرقام في الواجهة
دالة تنسيق واحدة تستعملها كل الشاشات: فاصل الآلاف، وخانات `DECIMAL` كما وصلت نصاً، وعلامة الناقص الحقيقية. يُستثنى عمود اسمه `id` أو ينتهي بـ`_id`، وفي المستعرض كل مفتاح أساسي أو أجنبي من الفهرس. محاور الرسوم ("45 ألف") كما هي. CSV لا يتغير.
**اختبار `vitest`:** صحيح كبير، و`DECIMAL` نصي بخاناته، وسالب، وعمود معرّف بلا فاصل، وقيمة غير رقمية كما هي.

### 3. رمز الريال
مكوّن واحد يرسم رمز الريال السعودي الرسمي SVG مضمّناً، من مصدر ساما الرسمي، واذكر المصدر والرابط في التقرير. حجمه وارتفاعه ولونه من الرقم الذي بجانبه، ومكانه ومسافته حسب دليل ساما للاستخدام، واسمه لقارئ الشاشة "ريال سعودي". يظهر في المؤشر والجداول وتلميحات الرسوم ومحورها حين يكون العمود في `money`.
في المحرر: قائمة اختيار متعدد "أعمدة المبالغ" من أعمدة نتيجة المعاينة، وفارغة افتراضياً.

### 4. لوحة ألوان الرسوم
سلسلة واحدة بلون التمييز. أكثر من سلسلة باللوحة الثابتة في `DESIGN.md` بترتيبها، للوضعين، ومن القيم في `tokens.css` لا من أرقام داخل الكود. السلسلة السادسة وما بعدها تُجمع في "أخرى" بلون `prev`، والمقارنة بالفترة السابقة بلون `prev` دائماً. يشمل الدائري.
**اختبار `vitest`:** ترتيب الألوان، والجمع في "أخرى"، وسلسلة واحدة بلون التمييز.

## شرط القبول
* `just check` يمر، و`git status --short` فارغ قبل الدمج.
* كاشف Impeccable `.claude/skills/impeccable/scripts/impeccable detect --json frontend/src` بلا نتائج.
* **تحقق بصري:** بالإعداد نفسه في `docs/tracks/web-design.md` لكن باسم compose `mijhar-format-db` ومنفذ 33151، والخادم على `127.0.0.1:8090`، وVite على 5183 مع `PUBLIC_URL=http://web-format.localhost:5183`. صور 1440 و390 لمؤشر برمز الريال، وجدول بأرقام كبيرة وعمود معرّف، ورسم بثلاث سلاسل، ورسم بسبع سلاسل (فيه "أخرى")، في `docs/reports/web-format/`.
* قاعدة القرص (AGENTS.md و-10): `export CARGO_TARGET_DIR="$PWD/target"` لأن المسار يعدّل Rust، وبعد الدمج احذف `target/` والحاويات التي أنشأتها.
* ادمج نفسك حسب AGENTS.md القسم و-2، وتقرير الإغلاق في `docs/reports/web-format.md`.
