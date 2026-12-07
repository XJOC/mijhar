# المسار: web-finish

| | |
| --- | --- |
| المرحلة | 6 (ما تركته تقارير `web-editor` و`web-explorer` و`auth-polish`) |
| الفرع | `track/web-finish` |
| الـworktree | `../mijhar-wt/web-finish` |
| يعتمد على | `web-editor` و`web-explorer` و`web-polish` و`auth-polish` (مدموجة) |
| يعمل بالتوازي مع | `decimal-text` (في `charts/chartData.ts` و`kpi.ts` و`format.ts` و`DataTable.tsx`) و`packaging` |

## الهدف
ست تتمات صغيرة في الواجهة. المرجع: فقرات "أسئلة مفتوحة" و"عيوب رأيتها" في `docs/reports/web-editor.md` و`docs/reports/web-explorer.md` و`docs/reports/auth-polish.md`، والقسم 8 في `PROJECT_PLAN.md`.

## الملفات المسموح تعديلها
* `frontend/src/features/editor/**`
* `frontend/src/features/explorer/**`
* `frontend/src/features/admin/users/**`
* `frontend/src/features/dashboards/charts/chartConfig.ts` واختباره
* `frontend/src/App.tsx`: استعادة التمرير فقط
* `frontend/src/i18n/ar.json` و`frontend/src/i18n/index.ts` (صيغ الجمع فقط)

لا تلمس `charts/chartData.ts` ولا `kpi.ts` ولا `format.ts` ولا `components/DataTable.tsx` (مسار `decimal-text` يعمل فيها) ولا `crates/`. لا حزمة جديدة.

## الشرائح (commit لكل شريحة على الأقل)

### 1. إكمال الجداول والأعمدة في المحرر
`GET /projects/:id/schema` صار موجوداً وشكله في القسم 8. المحرر يستعمل استعلام `/schema` ومفتاحه من `features/explorer/schema.ts` (لا استعلام ثانٍ)، ويمرّره إلى `schemaCompletionSource` من `lang-sql`. مدير بلا وصول للفهرس (خطأ أو `catalog_too_large`) يبقى له إكمال الكلمات وحده، بلا رسالة خطأ تعطّل المحرر. داخل `{{` تظهر أسماء الفلاتر وحدها.
**اختبارات `vitest`:** تحويل رد `/schema` إلى شكل الإكمال.

### 2. زر فك الربط للمربوط فقط
`User.is_linked` موجود في الرد. `UnlinkAction` يظهر للمستخدم المربوط فقط.

### 3. التمرير عند التنقل
الانتقال إلى صفحة جديدة يبدأ من أعلاها، والرجوع يعيد الموضع السابق، بما يوفره `react-router` المثبّت. إن كان يتطلب تغيير نوع الـrouter في `App.tsx`، فتوقف واكتب البديل في التقرير؛ لا تعد كتابة التوجيه.

### 4. صفحة مستعرض فارغة تُبقي الترويسة
نتيجة بلا صفوف (بحث بلا تطابق) تعرض ترويسة الجدول وعمود الفرز الفعّال، وتحتها رسالة الفراغ.

### 5. الجمع العربي للأعداد
"نحو 3 صفوف" لا "نحو 3 صف": دالة جمع واحدة في `i18n/index.ts` فوق `Intl.PluralRules('ar')`، بمفاتيح `ar.json` لكل صيغة، تستعملها عبارات الصفوف في المستعرض. اختبار `vitest` للأعداد 0 و1 و2 و3 و11 و100.

### 6. آخر تسمية على المحور الأفقي
تقرير `web-editor` رأى آخر تسمية مقصوصة في الرسم الخطي (`-11-05` بدل `2026-11-05`). تحقق أولاً هل ما زال العيب بعد `web-polish`؛ إن زال فاكتب ذلك ولا تغيّر شيئاً.

## شرط القبول
* `just check` يمر، و`git status --short` فارغ قبل الدمج.
* **تحقق بصري إلزامي:** قاعدة MySQL من `scripts/test-db.compose.yml` باسم compose `mijhar-wf-db` ومنفذ خاص، والخادم `cargo run -p bi-server --features dev-login` على `BIND_ADDR=127.0.0.1:8087` مع `PUBLIC_URL=http://web-finish.localhost:5180`، والواجهة `DEV_API_PROXY=http://127.0.0.1:8087 npx vite --host 127.0.0.1 --port 5180`. جرّب كل شريحة، واذكر ما رأيته فعلاً وما لم تستطع، وحجم الواجهة (gzip) قبل وبعد.
* قاعدة القرص (AGENTS.md و-10): هذا مسار واجهة، فيبني في المجلد المشترك ولا يضبط `CARGO_TARGET_DIR`. بعد الدمج احذف حاويات Docker التي أنشأتها.
* ادمج نفسك حسب AGENTS.md القسم و-2، وتقرير الإغلاق في `docs/reports/web-finish.md`.
