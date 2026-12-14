# فحص إصدار مِجهَر 2.6.0

## الملفات

- `Cargo.lock` يضبط أرقام حزم مساحة العمل الأربع دون تغيير التبعيات.
- `Cargo.toml` يرفع إصدار مساحة العمل.
- `DESIGN.md` يشرح الترتيب المباشر ومراجعة التخطيطات.
- `PROJECT_PLAN.md` يسجل القرار وعقد المعاينة.
- `README.ar.md` يوضح الميزة بالعربية.
- `README.md` يوضح الميزة بالإنجليزية.
- `crates/bi-server/src/routes/admin/layouts.rs` يفصل المعاينة عن معاملة تطبيق اللوحات.
- `crates/bi-server/src/routes/admin/layouts/file.rs` يعالج الملفات دون اتصال خارجي.
- `crates/bi-server/src/routes/admin/layouts/matching.rs` يطابق البطاقات ويحوّل أبعادها.
- `crates/bi-server/src/routes/admin/layouts/tests.rs` يختبر المطابقة والتعارض وتراجع الدفعة.
- `crates/bi-server/src/routes/admin/mod.rs` يقصر المسارات على المسؤول.
- `crates/bi-store/src/repos/arrangement.rs` يشارك قواعد الموضع والحجم بين مساري الحفظ.
- `crates/bi-store/src/repos/arrangement/snapshot.rs` يقرأ حالة التبويبات والبطاقات اللازمة للمراجعة.
- `docs/deploy/metabase.md` يشرح مدخلات المطابقة وحدودها.
- `docs/releases/v2.6.0.md` يعرض ملاحظات الترقية.
- `frontend/src/App.tsx` يسجل مسار الإعدادات.
- `frontend/src/features/admin/layouts/LayoutFile.tsx` يعرض اختيار ملفات التخطيط.
- `frontend/src/features/admin/layouts/LayoutReview.tsx` يعرض التخطيط المقترح واختيار اللوحات.
- `frontend/src/features/admin/layouts/MetabaseLayoutsPage.tsx` ينظم المعاينة وإعادة المحاولة والحفظ.
- `frontend/src/features/admin/layouts/file.test.ts` يختبر عزل بيانات التخطيط وحدود الملفات.
- `frontend/src/features/admin/layouts/file.ts` ينتقي حقول التخطيط في المتصفح.
- `frontend/src/features/admin/layouts/layouts.test.tsx` يختبر اختيار الدفعة ونطاق الصفحة.
- `frontend/src/features/admin/layouts/layouts.ts` يربط الواجهة بطلبات المطابقة.
- `frontend/src/features/admin/layouts/lazyRoute.tsx` يحمّل الميزة عند الطلب.
- `frontend/src/features/dashboards/DashboardContent.tsx` يعرض وضع الترتيب فوق اللوحة.
- `frontend/src/features/dashboards/DashboardHeader.tsx` يضيف مدخل الترتيب ومطابقة لوحة واحدة.
- `frontend/src/features/dashboards/DashboardRoles.test.tsx` يختبر ظهور أدوات الترتيب حسب الدور.
- `frontend/src/features/dashboards/arrange/ArrangeChrome.tsx` يعرض أدوات الترتيب المباشر.
- `frontend/src/features/dashboards/arrange/ArrangeMode.tsx` يحفظ مواضع البطاقات ونمط الترتيب.
- `frontend/src/features/dashboards/arrange/CardOverlay.tsx` يدعم اختيار الموضع باللمس.
- `frontend/src/features/dashboards/arrange/InlineToolbar.test.tsx` يختبر شريط الترتيب.
- `frontend/src/features/dashboards/arrange/useArrangeEntry.ts` يدير فتح وضع الترتيب وإغلاقه.
- `frontend/src/features/editor/SizeSelect.tsx` يشارك اختيار المقاس مع المحرر.
- `frontend/src/features/editor/WidgetRow.tsx` يعيد استخدام أدوات عرض البطاقة.
- `frontend/src/features/workspace/settingsPages.ts` يضيف مدخل إعدادات التخطيطات.
- `frontend/src/i18n/ar.json` يضيف العبارات العربية.
- `frontend/src/i18n/en.json` يضيف العبارات الإنجليزية.
- `tools/metabase-import/src/charts.rs` يتيح استعمال التحويل نفسه في المطابقة.
- `tools/metabase-import/src/fetch/layouts.rs` يقرأ بيانات التخطيط من Metabase.
- `tools/metabase-import/src/fetch/mod.rs` يتيح قارئ التخطيط للمكتبة المشتركة.
- `docs/tracks/release-2-6-0.md` يحدد نطاق الإصدار.
- `docs/reports/release-2-6-0.md` يلخص التحقق.

## النتيجة

طابقت ملفات المنتج في مرشح الإصدار النسخة المختبرة. نجح `just check` بما فيه الاختبار الذاتي للقواعد وفحصها و`cargo fmt --all -- --check` و`cargo clippy --workspace --all-targets -- -D warnings` و`cargo test --workspace` مع ١٩٥٤ اختبارًا، ثم `npm run typecheck` و`npm run lint` و`npm run test` مع ٢١٩٩ اختبارًا في ٢٨٥ ملفًا و`npm run build`. نجح `git diff --check`. تحققت مراجعة Chromium من الواجهة بالعربية والإنجليزية في المظهرين على عرضي ٣٩٠ و١٤٤٠. شمل التحقق قاعدة مؤقتة ومراجعة ما بعد الحفظ. لم يُختبر اتصال حي بموقع Metabase ولم يُشغّل `just mem` لعدم تغيير تنفيذ استعلامات المشاريع. لا ترحيل لقاعدة البيانات منذ 2.5.0. يبقى الارتفاع تقريبيًا وتُتخطى المطابقات الملتبسة.
