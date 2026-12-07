# المسار: web-axis

| | |
| --- | --- |
| المرحلة | مراجعة التصميم بعد `web-bench-fix` |
| الفرع | `track/web-axis` |
| الـworktree | `../mijhar-wt/web-axis` |
| يعتمد على | `main` بعد commit هذا الملف. الشريحة تنتظر دمج `web-last` |
| يعمل بالتوازي مع | `web-last` (في `features/dashboards/`) حتى يُدمج |

## الهدف
المحور الرأسي يضع تسمية على كل خط حين يكون مدى القيم ضيقاً: 11 تسمية من "148 ألف" إلى "158 ألف" في `docs/reports/web-bench-fix/existing-dark-1440-after.png`. المرجع: فقرة Chart axes في `DESIGN.md`، وفيها أن المحور الرأسي 6 تسميات على الأكثر بخطوات مدوّرة.

## الملفات المسموح تعديلها
* `frontend/src/features/dashboards/charts/chartConfig.ts` واختباره

لا تلمس غيرهما. لا حزمة جديدة.

## الشريحة (والاختبار الفاشل أولاً)
**ترتيب لازم:** لا تبدأ قبل أن يظهر `docs/reports/web-last.md` في `main` (`git log main --oneline -- docs/reports/web-last.md`). أعد التحقق كل 15 دقيقة، وحين يظهر نفّذ `git merge main` ثم ابدأ.

### 1. ست تسميات على الأكثر
محور القيم في الخط والمساحة والأعمدة يحمل 6 تسميات على الأكثر بخطوات مدوّرة (`maxTicksLimit` في Chart.js أو ما يعادله). خطوط الشبكة تتبع التسميات. لا يتغير شيء آخر.
**اختبار `vitest`:** إعداد المحور للأنواع الثلاثة يحدد 6 تسميات على الأكثر.

## شرط القبول
* `just check` يمر، و`git status --short` فارغ قبل الدمج. إن فشلت اختبارات `metabase_risk` أو `assets` بعد حذف worktree آخر، فالحل في البند 2 من أسئلة `docs/reports/web-craft.md`.
* كاشف Impeccable: `.claude/skills/impeccable/scripts/impeccable detect --json frontend/src` بلا نتائج.
* **تحقق بصري:**
  * **الإعداد:**
    * قاعدة MySQL من `scripts/test-db.compose.yml` باسم compose `mijhar-axis-db` ومنفذ 33251.
    * الخادم: `cargo run -p bi-server --features dev-login` على `BIND_ADDR=127.0.0.1:8099`، مع `PUBLIC_URL=http://web-axis.localhost:5189`.
    * الواجهة: `DEV_API_PROXY=http://127.0.0.1:8099 npx vite --host 127.0.0.1 --port 5189`.
  * **الصور:** قبل وبعد بالمقاس 1440x900 بالوضع الداكن، لرسم خطي مدى قيمه ضيق، ولرسم أعمدة.
  * **المكان:** `docs/reports/web-axis/`، بصيغة PNG.
* **قاعدة القرص (AGENTS.md و-10):** مسار واجهة، فيبني الخادم في المجلد المشترك `CARGO_TARGET_DIR="$PWD/../target"`. بعد الدمج أوقف الخادمين واحذف حاويات Docker التي أنشأتها.
* ادمج نفسك حسب AGENTS.md القسم و-2، وتقرير الإغلاق في `docs/reports/web-axis.md`.
