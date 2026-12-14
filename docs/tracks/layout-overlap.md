# مطابقة البطاقات المشتركة

طلب المالك مطابقة البطاقات المشتركة تلقائيًا مع عرض البطاقات المتخطاة في المعاينة. اعتمد المدير بتفويضه هذه الشرائح.

- مطابقة الملف والاتصال المباشر وفحص المواضع في `crates/bi-server/src/routes/admin/layouts.rs` و`layouts/file.rs` و`layouts/matching.rs` و`layouts/partial.rs` و`crates/bi-store/src/repos/arrangement.rs`.
- اختبارات المعاينة والحفظ في `crates/bi-server/src/routes/admin/layouts/partial/tests.rs`، وتجارب الواجهة في `frontend/src/features/admin/layouts/layouts.test.tsx`.
- عرض التفاصيل والعدادات في `frontend/src/features/admin/layouts/layouts.ts` و`LayoutReview.tsx` و`frontend/src/i18n/ar.json` و`frontend/src/i18n/en.json`.
- تحديث القرار والسلوك في `PROJECT_PLAN.md` و`DESIGN.md` و`docs/deploy/metabase.md`، وتسجيل النطاق في `docs/tracks/layout-overlap.md` والنتيجة في `docs/reports/layout-overlap.md`.

لا تُنشأ بطاقة أو تُحذف. لا تدخل بطاقة المصدر الإضافية في حساب المواقع. نثبت أي بطاقة محلية بلا مقابل في مكانها المحفوظ، ونرفض التداخل والالتباس وغياب المكان المحفوظ والمطابقة الفارغة. نختبر الرفع من التصدير دون تعديل، والتطبيق والرجوع إلى المعاينة، والتعارض، وبقاء بيانات العميل خارج المستودع. لا تغيير لمسار الاستعلام. فحوص الشريحة و`just check` قبل الدمج المحلي.
