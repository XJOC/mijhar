# المسار: web-tidy

| | |
| --- | --- |
| المرحلة | مراجعة التصميم بعد `web-craft` |
| الفرع | `track/web-tidy` |
| الـworktree | `../mijhar-wt/web-tidy` |
| يعتمد على | `web-cards` و`web-craft` (مدموجان)، و`main` بعد commit هذا الملف |
| يعمل بالتوازي مع | لا مسار واجهة آخر |

## الهدف
ثلاثة عيوب. الأول هو البند 1 من أسئلة `docs/reports/web-craft.md`، والآخران ظهرا في `docs/reports/web-craft/after-explorer-dark-1440.png` و`after-line-tooltip-dark-1440.png`. المرجع: `DESIGN.md` (فقرة Layout، وفقرة Data table)، والصفحة المرجعية `docs/design/dashboard-comp.html`.

## الملفات المسموح تعديلها
* `frontend/src/styles/tokens.css`: `--board-row` فقط
* `frontend/src/components/DataTable.tsx` واختباره
* `frontend/src/features/explorer/**` و`frontend/src/features/dashboards/**` و`frontend/src/features/editor/**`
* `frontend/src/i18n/ar.json` إن لزم نص

لا تلمس `crates/` ولا `DESIGN.md`. لا حزمة جديدة. أي قرار شكلي لا يحسمه `DESIGN.md` يمر بالـskill `impeccable`، ويُذكر في التقرير.

## الشرائح (commit لكل شريحة على الأقل، والاختبار الفاشل أولاً)

### 1. وحدة الصف 174px
`--board-row` من 152 إلى 174px، وهو ارتفاع بطاقة المؤشر في الصفحة المرجعية. بهذا يظهر سطر "مقابل" والقيمة السابقة في المؤشر الضيق (أربعة مؤشرات بجانب لوحة الاستعلام عند 1440) بلا قص، ويصير الرسم بصفين 349px كما في المرجع. ابحث عن أي قيمة أو اختبار يفترض 152 وعدّله.

### 2. رأس العمود الرقمي فوق أرقامه
في المستعرض، رأس العمود الرقمي في بداية الخلية والأرقام في نهايتها، فيبدو الرقم تحت عمود مجاور (`0.00` تحت `created_at`). بطاقة الجدول تحاذي الرأس مع الأرقام. المطلوب في كل جدول (المستعرض، وبطاقة الجدول، ومعاينة لوحة الاستعلام، ومعاينة المحرر): رأس العمود الرقمي في النهاية فوق أرقامه، والقرار في مكان واحد، بالقاعدة نفسها التي تقرر أن العمود رقمي.
**اختبار `vitest`:** عمود رقمي رأسه في النهاية، وعمود نصي رأسه في البداية.

### 3. التاريخ والوقت بلا "T"
الجداول تعرض اليوم `2026-12-06T17:58:12`. المطلوب كما في `DESIGN.md`: `2026-12-06 17:58:12`، كما تطبعها MySQL، في المستعرض وبطاقة الجدول والمعاينتين. ملفات CSV لا تتغير. دالة واحدة بجانب دالة تنسيق الأرقام، تطابق الصيغة التي يرسلها الخادم فعلاً (انظر اختبارات `DATETIME` و`TIMESTAMP` في المحرك).
**اختبار `vitest`:** قيمة `DATETIME`، وقيمة بأجزاء من الثانية، و`DATE` وحدها لا تتغير، ونص فيه حرف T (مثل "Tabuk") لا يتغير.

## شرط القبول
* `just check` يمر، و`git status --short` فارغ قبل الدمج. إن فشلت اختبارات `metabase_risk` في `bi-engine` أو `assets` في `bi-server` بعد حذف worktree آخر، فالسبب والحل في البند 2 من أسئلة `docs/reports/web-craft.md`.
* كاشف Impeccable: `.claude/skills/impeccable/scripts/impeccable detect --json frontend/src` بلا نتائج.
* **تحقق بصري إلزامي:** قاعدة MySQL من `scripts/test-db.compose.yml` باسم compose `mijhar-tidy-db` ومنفذ 33191، والخادم `cargo run -p bi-server --features dev-login` على `BIND_ADDR=127.0.0.1:8093` مع `PUBLIC_URL=http://web-tidy.localhost:5186`، والواجهة `DEV_API_PROXY=http://127.0.0.1:8093 npx vite --host 127.0.0.1 --port 5186`. صور قبل وبعد بالمقاس 1440x900 وبالوضعين: صف أربعة مؤشرات بجانب لوحة الاستعلام (الشكلان المتلاصق والمنفصل)، واللوحة كاملة بالمقاس 390x844، والمستعرض على جدول فيه أعمدة رقمية ونصية وتاريخ، وبطاقة جدول فيها تاريخ ووقت. في `docs/reports/web-tidy/` (PNG، كل صورة تحت 400 KB). اذكر ما رأيته فعلاً وما لم تستطع.
* قاعدة القرص (AGENTS.md و-10): مسار واجهة، فيبني الخادم في المجلد المشترك `CARGO_TARGET_DIR="$PWD/../target"`، ولا `target/` داخل المسار. بعد الدمج أوقف الخادمين واحذف حاويات Docker التي أنشأتها.
* ادمج نفسك حسب AGENTS.md القسم و-2، وتقرير الإغلاق في `docs/reports/web-tidy.md`.
