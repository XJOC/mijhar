# الجولة الثالثة للأداء

فوّض عمر التنفيذ في طلب سحب مستقل على أساس `5d2a7f77` من `origin/main`. لا دمج ولا نشر. نختبر إعادة ترتيب تحميل الشيفرة والبيانات عند الدخول وفتح اللوحات، وفصل محرك الرسم عن البطاقات التي لا ترسم. نقيس أثر كل خطوة على صفحة الدخول ولوحات المؤشرات والرسوم، مع ثبات الاستعلامات وحراس الوصول والأحجام وتكافؤ الواجهة.

## نطاق الملفات

- هذا الملف و`docs/reports/perf-third.md` وملفات القياس `scripts/perf-third*.py` عند الحاجة.
- `frontend/index.html` و`frontend/vite.config.ts` وداخل `frontend/src` ملفات `main.tsx` و`App.tsx` و`startup.ts` و`i18n/index.ts` و`features/auth/{AuthGuard,lazyRoutes}.tsx` و`features/workspace/lazyPages.tsx`.
- داخل `frontend/src/features/dashboards` ملفات `DashboardPage.tsx` و`DashboardScreen.tsx` و`DashboardContent.tsx` و`useDashboard.ts` و`WidgetBody.tsx` و`charts/{ChartCanvas,ResultChart}.tsx` و`charts/register.ts` واختبارات الملفات المذكورة بجوارها. لا تعديل لاختبارات القبول القائمة.

## التحقق

المنفذان المحليان 8354 و5394. خادم التطوير بقاعدة مؤقتة من 200 ألف صف. المقارنة في متصفح حقيقي بملفات الإنتاج، جلسات باردة متناوبة، 4 و32 بطاقة، 5000 صف للرسم والجدول، فحص الجوال والاتجاهين والثيمين والأخطاء. قياس الطلبات والأحجام والزمن والذاكرة. بناء Rust مشترك بعد فحص القرص ومن دون بناء إصدار. نشغّل `just check` واختبارات الواجهة. لا تعديل لمحرك الاستعلام أو بياناته أو سياسة الكاش.
