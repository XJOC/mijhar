# تجميع الإصدار ٢٫٨٫٠

اعتمد المالك دمج مسار الدخول المنفصل وإنهاء أعمال الأداء والمطابقة استعدادًا للنشر. يجمع المدير إعداد Google من الواجهة مع الحالة المعروضة سابقًا. نأخذ فرق المنتج والاختبارات ودليل التشغيل من `track/signin-control` عند `da8d6532` مع مستجدات الفرع الرئيسي. نحفظ السجل الخاص وتقاريره في فرعها، ونستعيض عنها بهذا الملف وتقرير الإغلاق دون أسماء أو بيانات خاصة. لا تعديل على تثبيت المستخدم أو على بياناته. يرث هذا المسار اختبارات التحقق في ملفات التغيير وخطة النشر المستقر.

## نطاق الملفات

- `PROJECT_PLAN.md`
- `crates/bi-server/src/auth/dev_login.rs`
- `crates/bi-server/src/auth/identity.rs`
- `crates/bi-server/src/auth/mod.rs`
- `crates/bi-server/src/auth/oidc.rs`
- `crates/bi-server/src/auth/provider.rs`
- `crates/bi-server/src/auth/provider/tests.rs`
- `crates/bi-server/src/auth/signin.rs`
- `crates/bi-server/src/config.rs`
- `crates/bi-server/src/error.rs`
- `crates/bi-server/src/main.rs`
- `crates/bi-server/src/routes/admin/mod.rs`
- `crates/bi-server/src/routes/admin/sign_in.rs`
- `crates/bi-server/src/routes/admin/sign_in/google.rs`
- `crates/bi-server/src/routes/admin/sign_in_tests.rs`
- `crates/bi-server/src/routes/admin/sign_in_tests/google.rs`
- `crates/bi-server/src/routes/admin/sign_in_tests/methods.rs`
- `crates/bi-server/src/secret.rs`
- `crates/bi-server/src/state.rs`
- `crates/bi-store/src/repos/settings.rs`
- `docs/deploy/install.md`
- `frontend/src/api/signInTypes.ts`
- `frontend/src/api/types.ts`
- `frontend/src/features/admin/signin/GoogleClientForm.tsx`
- `frontend/src/features/admin/signin/GoogleSettings.tsx`
- `frontend/src/features/admin/signin/SignInPage.test.tsx`
- `frontend/src/features/admin/signin/SignInPage.tsx`
- `frontend/src/features/admin/signin/googleInput.test.ts`
- `frontend/src/features/admin/signin/googleInput.ts`
- `frontend/src/features/admin/signin/signInInput.test.ts`
- `frontend/src/i18n/ar.json`
- `frontend/src/i18n/en.json`
- `Cargo.toml`
- `Cargo.lock`
- `README.md`
- `README.ar.md`
- `docs/releases/v2.8.0.md`
- `docs/tracks/release-280.md`
- `docs/reports/release-280.md`

التنفيذ بشرائح منفصلة من ثلاثة إلى ستة ملفات حسب المسؤولية. يقتصر تغيير ملف الحزم على رقم الإصدار. لا مكتبات جديدة. مراجعة الترقية ببيانات SQLite مؤقتة، واختبارات الدخول وإعداد Google المحلية دون تشغيل حساب حقيقي، وفحص واجهة الإدارة بالعربية والإنجليزية على المنفذ ١٨٦٤٠. لا ربط بمزوّد خارجي نيابة عن المستخدم. نراجع عقود النسخ الاحتياطي والاستعادة ونختبر البوابة كاملة بعد دمج مساري الأداء والمطابقة. يتولى المدير الرفع والإصدار بعد نجاح الفحوص.

## استكمال مطابقة تخطيطات Metabase

اعتمد المدير الربط اليدوي لبطاقات اختلفت أسماؤها أو تعذّر تمييزها في تبويبات متطابقة. تظل المعاينة الآلية لكل اللوحات متاحة. تعرض المراجعة اختيار موضع بطاقة من المصدر لبطاقة محلية من النوع العام والتبويب نفسيهما. لا اعتماد فوري. يُرفض الربط المكرر أو الملتبس ويستمر فحص التداخل والبصمة عند المعاينة والحفظ. لا بيانات اتصال ولا SQL في طلب الربط أو إجابته. نعتمد ملفات هذه الشرائح فقط.

- `crates/bi-server/src/routes/admin/layouts.rs` و`crates/bi-server/src/routes/admin/layouts/{manual.rs,matching.rs,partial.rs,manual/tests.rs}` و`tools/metabase-import/src/fetch/layouts.rs` عند الحاجة.
- `frontend/src/features/admin/layouts/{layouts.ts,LayoutReview.tsx,ManualMatches.tsx,manual.ts,manual.test.ts,layouts.test.tsx}` وملفا الترجمة المعتمدان أعلاه. يختبر المدير ربط الخادم والواجهة على المنفذ ١٨٦٤٠.
- `docs/deploy/metabase.md` في قسم التخطيطات و`PROJECT_PLAN.md` في فقرة الربط وملفات الإصدار والتقرير أعلاه. لا تغييرات في الاستعلام أو إعدادات الأسئلة من هذا الربط.
