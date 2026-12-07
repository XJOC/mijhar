# المسار: web-polish

| | |
| --- | --- |
| المرحلة | 6 (عيوب رآها `web-dashboards` و`web-admin-extras` في المتصفح) |
| الفرع | `track/web-polish` |
| الـworktree | `../mijhar-wt/web-polish` |
| يعتمد على | `web-dashboards` و`web-admin-extras` (مدموجان) |
| يعمل بالتوازي مع | `web-editor` و`web-explorer` في `frontend/` |

## الهدف
خمسة عيوب في مكونات مشتركة ظهرت عند أول تحقق في المتصفح. المرجع: فقرة "عيوب رأيتها" في `docs/reports/web-dashboards.md`، وفقرة "افتراضات وأسئلة مفتوحة" في `docs/reports/web-admin-extras.md`، والقسم 9 في `PROJECT_PLAN.md`.

## الملفات المسموح تعديلها
* `frontend/src/components/ErrorState.tsx` و`ConfirmAction.tsx` و`AppLayout.tsx`
* `frontend/src/api/errors.ts`: إضافة فقط
* `frontend/src/features/workspace/Sidebar.tsx`
* `frontend/src/features/dashboards/charts/chartConfig.ts` واختباره
* `frontend/src/features/dashboards/WidgetCard.tsx`: ارتفاع بطاقة KPI فقط
* `frontend/src/features/admin/users/UnlinkAction.tsx`: استعمال `confirmLabel` فقط
* `frontend/src/tokens.css` أو ملف tokens الموجود: إضافة فقط
* `frontend/src/i18n/ar.json`: إضافة سطور، وحذف `dashboard.placeholder` غير المستعمل

لا تلمس `features/editor` ولا `features/explorer` ولا `components/DataTable*` ولا `components/form.tsx` ولا `App.tsx` ولا `crates/`. لا حزمة جديدة.

## الشرائح (commit لكل شريحة على الأقل)

### 1. زر الإعادة حيث ينفع فقط
`ErrorState` لا يعرض "إعادة المحاولة" مع `403` و`404` وأخطاء لا يغيّرها التكرار (`blocked` و`invalid_input` وأمثالها). القائمة في مكان واحد في `api/errors.ts`، مع اختبار `vitest`. الاستعمالات الحالية لا تتغير.

### 2. نص زر التأكيد
`ConfirmAction` يقبل `confirmLabel` اختيارياً (الافتراضي الحالي يبقى). `UnlinkAction` يستعمل "نعم، فك الربط" ويستعيد صياغة السؤال الطبيعية.

### 3. القائمة الجانبية على الشاشة الضيقة
تحت `md` تُطوى القائمة خلف زر في الشريط العلوي وتُفتح فوق المحتوى، وتُغلق عند اختيار رابط أو بـEscape. فوق `md` لا يتغير شيء. بالخصائص المنطقية وحدها.

### 4. الرسم الخطي بنقاط كثيرة
في `chartConfig.ts`: فوق عدد نقاط محدد (ثابت مسمّى) لا تُرسم دوائر النقاط، وتسميات المحور الأفقي تُخفَّف تلقائياً بلا ميل 45°، ولا تُقص أول تسمية في `rtl`. المحور الأفقي يبقى من اليمين في `rtl` (قرار المدير: يطابق اتجاه القراءة). اختبارات للعتبة.

### 5. ارتفاع بطاقة KPI
القيمة تتوسط البطاقة عمودياً حين يتمدد الصف، بدل فراغ تحتها.

## شرط القبول
* `just check` يمر، و`git status --short` فارغ قبل الدمج.
* **تحقق بصري إلزامي:** قاعدة MySQL من `scripts/test-db.compose.yml` باسم compose `mijhar-wp-db` ومنفذ خاص، والخادم `cargo run -p bi-server --features dev-login` على `BIND_ADDR=127.0.0.1:8085` مع `PUBLIC_URL=http://web-polish.localhost:5178`، والواجهة `DEV_API_PROXY=http://127.0.0.1:8085 npx vite --host 127.0.0.1 --port 5178`، وتُفتح من `http://web-polish.localhost:5178` (اسم مضيف خاص بك، لأن الكوكي يتبع المضيف لا المنفذ). جرّب كل شريحة قبل وبعد، ومنها خط بـ180 نقطة وخط بـ10 نقاط، وعرض 400px و1280px.
* اذكر في التقرير ما رأيته فعلاً وما لم تستطع، وحجم الواجهة (gzip) قبل وبعد.
* `export CARGO_TARGET_DIR="$PWD/target"` قبل أي أمر cargo.
* ادمج نفسك حسب AGENTS.md القسم و-2، وتقرير الإغلاق في `docs/reports/web-polish.md`.
