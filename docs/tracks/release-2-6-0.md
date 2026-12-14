# إصدار مِجهَر 2.6.0

اعتمد المدير نشر ترتيب البطاقات المباشر ومطابقة التخطيطات من الملفات أو الاتصال المباشر. تُنقل ملفات المنتج المطابقة للنسخة المختبرة فقط من المسارين إلى فرع يبدأ عند آخر نسخة منشورة على الفرع الرئيسي. تُستبعد ملفات العمل والتقارير الداخلية. يشمل النطاق رقم إصدار الحزم الأربع دون تغيير التبعيات. يسبق النشر فحص قواعد المشروع والاختبارات وبناء الواجهة ومراجعة محتويات الفرق الصادر. يتحقق المدير من حزم Linux وصورة Docker بعد النشر.

## الملفات المعتمدة

- `Cargo.lock`
- `Cargo.toml`
- `DESIGN.md`
- `PROJECT_PLAN.md`
- `README.ar.md`
- `README.md`
- `crates/bi-server/src/routes/admin/layouts.rs`
- `crates/bi-server/src/routes/admin/layouts/file.rs`
- `crates/bi-server/src/routes/admin/layouts/matching.rs`
- `crates/bi-server/src/routes/admin/layouts/tests.rs`
- `crates/bi-server/src/routes/admin/mod.rs`
- `crates/bi-store/src/repos/arrangement.rs`
- `crates/bi-store/src/repos/arrangement/snapshot.rs`
- `docs/deploy/metabase.md`
- `docs/releases/v2.6.0.md`
- `frontend/src/App.tsx`
- `frontend/src/features/admin/layouts/LayoutFile.tsx`
- `frontend/src/features/admin/layouts/LayoutReview.tsx`
- `frontend/src/features/admin/layouts/MetabaseLayoutsPage.tsx`
- `frontend/src/features/admin/layouts/file.test.ts`
- `frontend/src/features/admin/layouts/file.ts`
- `frontend/src/features/admin/layouts/layouts.test.tsx`
- `frontend/src/features/admin/layouts/layouts.ts`
- `frontend/src/features/admin/layouts/lazyRoute.tsx`
- `frontend/src/features/dashboards/DashboardContent.tsx`
- `frontend/src/features/dashboards/DashboardHeader.tsx`
- `frontend/src/features/dashboards/DashboardRoles.test.tsx`
- `frontend/src/features/dashboards/arrange/ArrangeChrome.tsx`
- `frontend/src/features/dashboards/arrange/ArrangeMode.tsx`
- `frontend/src/features/dashboards/arrange/CardOverlay.tsx`
- `frontend/src/features/dashboards/arrange/InlineToolbar.test.tsx`
- `frontend/src/features/dashboards/arrange/useArrangeEntry.ts`
- `frontend/src/features/editor/SizeSelect.tsx`
- `frontend/src/features/editor/WidgetRow.tsx`
- `frontend/src/features/workspace/settingsPages.ts`
- `frontend/src/i18n/ar.json`
- `frontend/src/i18n/en.json`
- `tools/metabase-import/src/charts.rs`
- `tools/metabase-import/src/fetch/layouts.rs`
- `tools/metabase-import/src/fetch/mod.rs`
- `docs/tracks/release-2-6-0.md`
- `docs/reports/release-2-6-0.md`
