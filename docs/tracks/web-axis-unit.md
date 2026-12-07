# المسار: web-axis-unit

| | |
| --- | --- |
| المرحلة | مراجعة التصميم بعد `web-axis` |
| الفرع | `track/web-axis-unit` |
| الـworktree | `../mijhar-wt/web-axis-unit` |
| يعتمد على | `web-axis` (مدموج)، و`main` بعد commit هذا الملف |
| يعمل بالتوازي مع | `web-ends` (في `App.tsx` و`WidgetEditorPage.tsx` و`ProjectPage.tsx`) |

## الهدف
المحور الواحد يخلط وحدتين: "1 ألف" أعلاه، و800 و600 تحته. الصورة في `docs/reports/web-axis/bar-editor-dark-1440-after.png`، والسبب في البند 1 من أسئلة `docs/reports/web-axis.md`. المرجع: فقرة Chart axes في `DESIGN.md`. كل تسميات محور القيم تأخذ وحدة واحدة تُختار من أكبر تسمية:
* أقل من 10,000: أرقام كاملة بفاصل الآلاف.
* من 10,000: "ألف".
* من مليون: "مليون".
* من مليار: "مليار".

## الملفات المسموح تعديلها
* `frontend/src/features/dashboards/charts/format.ts` و`chartConfig.ts` واختباراتهما

لا تلمس غيرها. لا حزمة جديدة. التلميح والمؤشر والجداول لا تتغير.

## الشريحة (والاختبار الفاشل أولاً)
### 1. وحدة واحدة للمحور
اختيار الوحدة في دالة واحدة في `format.ts` تأخذ أكبر قيمة مطلقة بين تسميات المحور. `callback` في محور القيم يمرر تسميات المحور كلها (الوسيط الثالث في Chart.js) ليختار منها مرة.
**اختبار `vitest`:**
* محور أكبره 1,000: "1,000" و"800" بلا "ألف".
* محور أكبره 150,000: "50 ألف".
* محور أكبره 1,500,000: "0.5 مليون" و"1.5 مليون".
* محور فيه قيم سالبة: الوحدة من أكبر قيمة مطلقة، والسالب بعلامة الناقص الحقيقية.

## شرط القبول
* `just check` يمر، و`git status --short` فارغ قبل الدمج. إن فشلت اختبارات `metabase_risk` أو `assets` بعد حذف worktree آخر، فالحل في البند 2 من أسئلة `docs/reports/web-craft.md`.
* كاشف Impeccable: `.claude/skills/impeccable/scripts/impeccable detect --json frontend/src` بلا نتائج.
* **تحقق بصري:**
  * **الإعداد:**
    * قاعدة MySQL من `scripts/test-db.compose.yml` باسم compose `mijhar-axisunit-db` ومنفذ 33261.
    * الخادم: `cargo run -p bi-server --features dev-login` على `BIND_ADDR=127.0.0.1:8101`، مع `PUBLIC_URL=http://web-axis-unit.localhost:5191`.
    * الواجهة: `DEV_API_PROXY=http://127.0.0.1:8101 npx vite --host 127.0.0.1 --port 5191`.
  * **الصور:** قبل وبعد بالمقاس 1440x900 بالوضع الداكن، لرسم أعمدة أكبر قيمه نحو ألف، ولرسم خطي بالآلاف.
  * **المكان:** `docs/reports/web-axis-unit/`، بصيغة PNG.
* **قاعدة القرص (AGENTS.md و-10):** مسار واجهة، فيبني الخادم في المجلد المشترك `CARGO_TARGET_DIR="$PWD/../target"`. بعد الدمج أوقف الخادمين واحذف حاويات Docker التي أنشأتها.
* ادمج نفسك حسب AGENTS.md القسم و-2، وتقرير الإغلاق في `docs/reports/web-axis-unit.md`.
