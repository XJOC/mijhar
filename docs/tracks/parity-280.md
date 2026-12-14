# القيم الافتراضية الثابتة للوحات Metabase

أقرّ المدير قبل التنفيذ استيراد القيم الثابتة المتوافقة من إعداد فلتر اللوحة، وحفظها في `filters_json` بواسطة حقل `default_values` اختياري. لا تغيير في بنية SQLite أو الاستعلامات. تُستخدم القيم عند فتح اللوحة إن لم يُحدِّد الرابط قيمة، ويُمثَّل المسح بقيمة رابط فارغة. تتقدم قيمة المستخدم على المستوردة. تبقى الروابط العامة والتقارير على اختياراتها المحفوظة. تتجاهل إعادة النقل اللوحة الموجودة، وتقتصر هذه الميزة على اللوحات التي تُنشأ. لا ترث الأسئلة المشتركة قيم لوحاتها. يوضّح التقرير ما لم يُنقل دون طباعة القيم.

## الملفات المعتمدة

تُقسّم التغييرات إلى شرائح، ولا تتجاوز القائمة التالية. تظهر أقواس الجمع نسبة إلى المجلد المحدد. التغيير في بعض ملفات الخادم والتخزين مخصص لإكمال حقول عينات الاختبار عند توسيع النوع.

- التخزين في `crates/bi-store` ضمن `src/{json_fields.rs,filter_defaults.rs,lib.rs}` و`tests/dashboards.rs`.
- الخادم في `crates/bi-server` ضمن `src/{routes/admin/dashboards.rs,routes/admin/dashboards/tests.rs,routes/admin/questions.rs,rbac/locks.rs,query/filters.rs,alerts/live_tests/mod.rs,routes/admin/alerts/body.rs,routes/admin/alerts/tests/fields.rs,routes/build_tests/guards.rs,routes/build_tests/mod.rs,routes/export/about.rs,test_support/fixtures.rs}` و`tests/public_links.rs`.
- أداة النقل في `tools/metabase-import` ضمن `src/{lib.rs,dashboard_filters.rs,filter_values.rs,filter_defaults.rs,report/parity.rs,mailings/values.rs}` و`tests/{distinct_results.rs,import.rs,multi_project.rs,tabs_and_charts.rs}`.
- الواجهة في `frontend/src` ضمن `api/types.ts` و`features/{dashboards/filters.ts,dashboards/filters.test.ts,editor/filterInput.ts,editor/filterInput.test.ts}`.
- التوثيق في `PROJECT_PLAN.md` و`docs/deploy/metabase.md` و`docs/tracks/parity-280.md` و`docs/reports/parity-280.md`.

يكون الاختبار بملفات وقواعد مؤقتة مصطنعة. تشمل حالات القبول فتح اللوحة ومسح الفلتر وإعادة التحميل وتبديل التبويبات وتعديل وصف الفلتر وحدود القيمة وتقارير القيم المرفوضة وإعادة الاستيراد. تُفحص الأحجام قبل وبعد و`just check`، ويُنسَّق فحص الذاكرة مع المدير. عند الرجوع بعد حفظ الحقل الجديد يلزم استرجاع النسخة السابقة من مخزن التطبيق ومفتاحها لأن الإصدارات الأقدم ترفض مفاتيح JSON المجهولة.
