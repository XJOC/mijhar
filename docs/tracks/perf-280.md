# جمع تحسينات فتح اللوحات ٢٫٨٫٠

اعتمد المدير دمج تحسينات الواجهة من طلب السحب ٢ فوق `b53d3dd9` مع الحفاظ على طلب تعريف واحد والشاشات الحالية. مصدر التغييرات `track/perf-third` عند `f46a48f9`. نأخذ فروق الواجهة فقط، ونراجع ملفًا ملفًا دون تعديل الفرع الأصلي أو نقل تاريخه أو تقاريره. لا نشر.

## الملفات

- `docs/tracks/perf-280.md` و`docs/reports/perf-280.md`.
- `frontend/src/App.tsx` و`frontend/src/features/auth/lazyRoutes.tsx` و`frontend/src/features/workspace/lazyPages.tsx` و`frontend/src/main.tsx` و`frontend/src/startup.ts` و`frontend/src/startup.test.ts`.
- `frontend/src/features/dashboards/DashboardContent.tsx` و`frontend/src/features/dashboards/DashboardPage.tsx` و`frontend/src/features/dashboards/charts/ChartCanvas.tsx` و`frontend/vite.config.ts`.
- عند الحاجة للتوفيق، `frontend/src/features/dashboards/DashboardScreen.tsx` و`frontend/src/features/dashboards/DashboardScreen.test.tsx` و`frontend/src/features/dashboards/DashboardRoles.test.tsx` و`frontend/src/features/dashboards/DashboardTabs.test.tsx`.

## القبول

نقارن الرابط المباشر للوحات الأرقام والرسوم في Chromium عند عرض الحاسوب ومحاكاة الجوال ببيانات محلية مصطنعة. نراقب عدد الطلبات وحجم شيفرة الدخول والتعافي من الأخطاء. يتاح خادم محلي بصورة ٢٫٧٫١ على المنفذ ١٨٦٣٤ عند الحاجة، ويُعاد Colima إلى حالته. يندمج الفرع بعد فحوص المشروع الكاملة ودون بيانات المستخدم.
