# المسار: web-bench-fix

| | |
| --- | --- |
| المرحلة | مراجعة المحرر بعد `web-workbench` |
| الفرع | `track/web-bench-fix` |
| الـworktree | `../mijhar-wt/web-bench-fix` |
| يعتمد على | `web-workbench` (مدموج)، و`main` بعد commit هذا الملف |
| يعمل بالتوازي مع | لا مسار واجهة آخر |

## الهدف
عيبان في المحرر الجديد مقارنةً بالصفحة المرجعية `docs/design/editor-comp.html`:
* **الشجرة الجانبية:** تظهر الآن على الحاسوب، فيضيق المحرر 240px وتصغر البطاقة في صفها. انظر `docs/reports/web-workbench/existing-dark-1440-app.png` بجانب `existing-dark-1440-comp.png`.
* **التفاف الاستعلام:** الاستعلام يلتف في الجوال. انظر `phone-sql-dark-390-app.png`.

المرجع: فقرة Card editor (بند Focus) وفقرة SQL block في `DESIGN.md`.

## الملفات المسموح تعديلها
* `frontend/src/components/AppLayout.tsx` واختباره إن وُجد
* `frontend/src/features/editor/**`
* `frontend/src/features/workspace/**`، فقط إن لزم لإخفاء الشجرة

لا تلمس `crates/` ولا `DESIGN.md` ولا `styles/tokens.css`. لا حزمة جديدة.

## الشرائح (commit لكل شريحة)

### 1. المحرر بلا شجرة على الحاسوب
صفحتا محرر البطاقة (بطاقة جديدة وبطاقة موجودة) بلا عمود الشجرة فوق 760px. الشريط العلوي يبقى، والمسار هو طريق الرجوع. في الجوال يبقى زر القائمة يفتح درج الشجرة كما هو. بقية الصفحات لا تتغير، ومنها محرر اللوحة.
**اختبار `vitest`** للشرط الذي يقرر إخفاء الشجرة: يُخفيها لمساري المحرر، ولا يُخفيها للوحة ولا لمحرر اللوحة.

### 2. الاستعلام لا يلتف
احذف `EditorView.lineWrapping` من `sqlEditorSetup.ts`. السطر الطويل يمرّر أفقياً في كل المقاسات، كما في فقرة SQL block. تحقق أن التمرير الأفقي يعمل باللمس في الجوال.

## شرط القبول
* `just check` يمر، و`git status --short` فارغ قبل الدمج. إن فشلت اختبارات `metabase_risk` أو `assets` بعد حذف worktree آخر، فالحل في البند 2 من أسئلة `docs/reports/web-craft.md`.
* كاشف Impeccable: `.claude/skills/impeccable/scripts/impeccable detect --json frontend/src` بلا نتائج.
* **تحقق بصري:**
  * **الإعداد:**
    * قاعدة MySQL من `scripts/test-db.compose.yml` باسم compose `mijhar-benchfix-db` ومنفذ 33231.
    * الخادم: `cargo run -p bi-server --features dev-login` على `BIND_ADDR=127.0.0.1:8098`، مع `PUBLIC_URL=http://web-bench-fix.localhost:5188`.
    * الواجهة: `DEV_API_PROXY=http://127.0.0.1:8098 npx vite --host 127.0.0.1 --port 5188`.
  * **الصور:** قبل وبعد، بالوضع الداكن:
    * المحرر على بطاقة موجودة بالمقاس 1440x900.
    * الجوال والاستعلام مفتوح بالمقاس 390x844.
    * اللوحة بالمقاس 1440x900، لتُثبت أن شجرتها باقية.
  * **المكان:** `docs/reports/web-bench-fix/`، بصيغة PNG، وكل صورة تحت 400 KB.
* **قاعدة القرص (AGENTS.md و-10):** مسار واجهة، فيبني الخادم في المجلد المشترك `CARGO_TARGET_DIR="$PWD/../target"`. بعد الدمج أوقف الخادمين واحذف حاويات Docker التي أنشأتها.
* ادمج نفسك حسب AGENTS.md القسم و-2، وتقرير الإغلاق في `docs/reports/web-bench-fix.md`.
