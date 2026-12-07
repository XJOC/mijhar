# المسار: web-tail

| | |
| --- | --- |
| المرحلة | 6 (ما تركه تقرير `web-finish`) |
| الفرع | `track/web-tail` |
| الـworktree | `../mijhar-wt/web-tail` |
| يعتمد على | `web-finish` و`decimal-text` (مدموجان) |
| يعمل بالتوازي مع | `mem-fix` و`server-tail` (كلاهما في `crates/`) |

## الهدف
ثلاث تتمات في الواجهة. المرجع: فقرتا "الشرائح" (البند 3) و"افتراضات وأسئلة مفتوحة" (البندان 1 و2) في `docs/reports/web-finish.md`.

## الملفات المسموح تعديلها
* `frontend/src/App.tsx`: نوع الـrouter واستعادة التمرير فقط
* `frontend/src/components/DataTable.tsx` واختباره
* `frontend/src/features/explorer/TableView.tsx` و`EmptyPage.tsx` (يُحذف)
* `frontend/src/features/dashboards/**`: فقط الملف الذي يعرض عبارة `export.truncated_after`
* `frontend/src/i18n/ar.json`: مفاتيح صيغ الجمع فقط

لا تلمس `crates/` ولا `features/editor`. لا حزمة جديدة.

## قرار محسوم (من المدير)
التمرير بالبديل (أ) من تقرير `web-finish`: `createBrowserRouter(createRoutesFromElements(...))` بشجرة `<Route>` الحالية كما هي، وعنصر جذر يعرض `<Outlet />` و`<ScrollRestoration />`، و`<RouterProvider>` مكان `<BrowserRouter>`. لا loaders ولا actions، ولا تغيير في أي مسار أو حارس دخول.

## الشرائح (commit لكل شريحة على الأقل)

### 1. التمرير عند التنقل
صفحة جديدة تبدأ من أعلاها، والرجوع يعيد الموضع السابق.

### 2. ترويسة الجدول مع الفراغ داخل `DataTable`
`DataTable` يعرض ترويسته (بأزرار الفرز) ورسالة الفراغ حين تكون الصفوف صفراً وأعمدته معروفة. `TableView` يستعمله، ويُحذف `EmptyPage.tsx`. لوحة بطاقتها بلا صفوف لا يتغير شكلها إن لم تكن أعمدتها معروفة.
**اختبار `vitest`:** صفوف صفر مع أعمدة تعرض الترويسة و`aria-sort`.

### 3. الجمع العربي لبقية عبارات الصفوف
"تم تصدير أول N صف فقط" و"عدد الصفوف: N" تستعملان `plural` الموجودة في `i18n/index.ts`، بمفاتيح الصيغ الست لكل عبارة.

## شرط القبول
* `just check` يمر، و`git status --short` فارغ قبل الدمج.
* **تحقق بصري إلزامي:** قاعدة MySQL من `scripts/test-db.compose.yml` باسم compose `mijhar-wt-db` ومنفذ خاص، والخادم `cargo run -p bi-server --features dev-login` على `BIND_ADDR=127.0.0.1:8088` مع `PUBLIC_URL=http://web-tail.localhost:5181`، والواجهة `DEV_API_PROXY=http://127.0.0.1:8088 npx vite --host 127.0.0.1 --port 5181`. جرّب: التنقل بين لوحة طويلة وصفحة أخرى ثم الرجوع، وتحديث الصفحة على رابط عميق، والدخول والخروج (الحراس كما كانت)، وبحث بلا تطابق في المستعرض، وعبارتي الصفوف. اذكر ما رأيته فعلاً وما لم تستطع، وحجم الواجهة (gzip) قبل وبعد.
* قاعدة القرص (AGENTS.md و-10): مسار واجهة، فيبني في المجلد المشترك: `CARGO_TARGET_DIR="$PWD/../target"` في الأمر نفسه، ولا `target/` داخل المسار. بعد الدمج احذف حاويات Docker التي أنشأتها وأوقف الخادمين.
* ادمج نفسك حسب AGENTS.md القسم و-2، وتقرير الإغلاق في `docs/reports/web-tail.md`.
