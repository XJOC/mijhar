# المسار: web-ends

| | |
| --- | --- |
| المرحلة | 8 (تتمة `web-last`) |
| الفرع | `track/web-ends` |
| الـworktree | `../mijhar-wt/web-ends` |
| يعتمد على | `web-last` (مدموج) |
| يعمل بالتوازي مع | `web-axis` (في `features/dashboards/charts/`) |

## الهدف
`web-last` أضاف رابط "العودة إلى الرئيسية" لصفحة "غير موجود"، وبقيت ثلاثة مواضع خارج ملفاته. المرجع: البندان 1 و2 من "الأسئلة المفتوحة" في `docs/reports/web-last.md`.

## الملفات المسموح تعديلها
* `frontend/src/App.tsx`: مسار `*` فقط
* `frontend/src/features/editor/WidgetEditorPage.tsx`
* `frontend/src/features/admin/projects/ProjectPage.tsx`
* اختبارات هذه الملفات

لا تلمس `crates/` ولا `features/dashboards/` ولا `components/` ولا `ar.json`: المكوّن `NotFound` والنصوص موجودة. لا حزمة جديدة.

## الشرائح (commit لكل شريحة، والاختبار الفاشل أولاً)

### 1. كل "غير موجود" فيه رابط الرجوع
* مسار `*` (مثل `/no/such/page`) يعرض `NotFound` بدل `EmptyState`.
* بطاقة غير موجودة في المحرر، ومشروع غير موجود في صفحة المشروع: الرسالة بلا "حدّث الصفحة"، ومعها الرابط، بالمكوّن نفسه الذي تستعمله اللوحة.

**اختبار `vitest`:** مسار غير معروف يعرض الرابط إلى `/`.

## شرط القبول
* `just check` يمر، و`git status --short` فارغ قبل الدمج.
* كاشف Impeccable: `.claude/skills/impeccable/scripts/impeccable detect --json frontend/src` بلا نتائج.
* **تحقق بصري:** قاعدة MySQL من `scripts/test-db.compose.yml` باسم compose `mijhar-ends-db` ومنفذ 33261، والخادم `cargo run -p bi-server --features dev-login` على `BIND_ADDR=127.0.0.1:8101` مع `PUBLIC_URL=http://web-ends.localhost:5191`، والواجهة `DEV_API_PROXY=http://127.0.0.1:8101 npx vite --host 127.0.0.1 --port 5191`. صورة لكل موضع من الثلاثة عند 1440x900 و390x844 في `docs/reports/web-ends/` (PNG، كل صورة تحت 400 KB). اذكر ما رأيته فعلاً وما لم تستطع.
* قاعدة القرص (AGENTS.md و-10): مسار واجهة، فيبني الخادم في المجلد المشترك `CARGO_TARGET_DIR="$PWD/../target"` بعد `cargo clean -p bi-engine -p bi-store -p bi-server -p metabase-import`. بعد الدمج أوقف الخادمين واحذف حاويات Docker التي أنشأتها.
* ادمج نفسك حسب AGENTS.md القسم و-2، وتقرير الإغلاق في `docs/reports/web-ends.md`.
