# تجميع مِجهَر ٢٫٨٫٠

يجمع هذا المسار تغييرات إدارة Google من فرع الدخول عند `da8d6532` على أساس `b53d3dd9`، دون نقل سجل الفرع وتقارير العمل القديمة. أضفنا ربط البطاقات المختلفة أو المتكررة من معاينة التخطيط. وثّقت المسارات الأخرى [المساعد المحلي](mcp-first.md) و[القياسات السابقة](perf-271.md) و[الأداء](perf-280.md) و[العد المميز](parity-271.md) و[القيم الافتراضية](parity-280.md).

## الملفات

- `Cargo.lock` يثبت رقم الحزم المحلية الأربع دون تغيير نسخ الاعتماديات.
- `Cargo.toml` يرفع إصدار مساحة العمل إلى 2.8.0.
- `PROJECT_PLAN.md` يثبت قراري إدارة Google وإعادة معاينة الربط اليدوي.
- `README.ar.md` يوضح مسار إعداد Google وأولوية إعداد الخادم بالعربية.
- `README.md` يوضح القرار نفسه بالإنجليزية.
- `crates/bi-server/src/auth/dev_login.rs` يراعي طريقة الدخول المفعلة في وضع التطوير.
- `crates/bi-server/src/auth/identity.rs` يوحّد التعرّف على مزوّد Google عند التحقق من الهوية.
- `crates/bi-server/src/auth/mod.rs` يسجل وحدة مزوّد الدخول.
- `crates/bi-server/src/auth/oidc.rs` يربط بدء الدخول والعودة بالمزوّد المختار ويحدّث حالة التحقق.
- `crates/bi-server/src/auth/provider.rs` يختار إعداد الخادم أو الإعداد المحفوظ ويتتبع تحقق المدير بحدود ثابتة.
- `crates/bi-server/src/auth/provider/tests.rs` يغطي الاختيار وحالة التأكيد وانتهائها.
- `crates/bi-server/src/auth/signin.rs` يطبّق طريقة الدخول الفعلية على الإعداد الأول وكلمة المرور.
- `crates/bi-server/src/config.rs` يوحّد التعرف على جهة إصدار الهوية.
- `crates/bi-server/src/error.rs` يعرّف استجابات أخطاء ضبط الدخول.
- `crates/bi-server/src/main.rs` يوضّح في سجل الإقلاع مصدر إعداد OIDC.
- `crates/bi-server/src/routes/admin/layouts.rs` يسجّل مسار المعاينة ويحدّ حجم الطلب والرد.
- `crates/bi-server/src/routes/admin/layouts/manual.rs` يتحقق من الربط حسب الفئة والتبويب والبصمة ومن عدم إعادة استخدام بطاقة.
- `crates/bi-server/src/routes/admin/layouts/manual/tests.rs` يغطي تغيير الاسم، والتكرار، والتبويب والنوع، وفصل المعاينة عن الحفظ.
- `crates/bi-server/src/routes/admin/layouts/matching.rs` يوحّد بناء النتيجة مع إظهار الأسماء والتبويبات عند الربط اليدوي.
- `crates/bi-server/src/routes/admin/layouts/partial.rs` يفصل تحديد البطاقات عن حساب مواضعها ويبقي البطاقات المحلية غير المقترنة في مواضعها.
- `crates/bi-server/src/routes/admin/mod.rs` يسجل إدارة عميل Google.
- `crates/bi-server/src/routes/admin/sign_in.rs` يعرض طرق الدخول وعنوان العودة حسب إعداد المزوّد.
- `crates/bi-server/src/routes/admin/sign_in/google.rs` يطبق الربط والفصل وحصر طريقة الدخول بعد التحقق.
- `crates/bi-server/src/routes/admin/sign_in_tests.rs` يحدّث تجهيز اختبارات إعدادات الدخول.
- `crates/bi-server/src/routes/admin/sign_in_tests/google.rs` يغطي إدارة Google وأولوية الخادم والتراجع عن الحصر.
- `crates/bi-server/src/routes/admin/sign_in_tests/methods.rs` يتحقق من الحقول المقروءة وطرق الدخول المفعّلة.
- `crates/bi-server/src/secret.rs` يفصل بيانات عميل Google المشفّرة عن بيانات الاتصال بالقواعد.
- `crates/bi-server/src/state.rs` يحتفظ بحالة التحقق المؤقتة في التطبيق.
- `crates/bi-store/src/repos/settings.rs` يقرأ ويحفظ إعدادات الدخول وبيانات العميل المشفّرة.
- `docs/deploy/install.md` يشرح خطوات الربط والاختبار والرجوع والنسخ الاحتياطي.
- `docs/deploy/metabase.md` يشرح مطابقة البطاقات المختلفة والمتكررة وحدودها.
- `docs/releases/v2.8.0.md` يوثّق مزايا الإصدار وترقيته والرجوع عنه باللغتين.
- `docs/tracks/release-280.md` يحدّد ملفات الدمج وخطة التحقق.
- `frontend/src/api/signInTypes.ts` يجمع أنواع واجهة إعداد الدخول.
- `frontend/src/api/types.ts` يربط أنواع الدخول بعقد الواجهة.
- `frontend/src/features/admin/layouts/LayoutReview.tsx` يعرض خيار ربط البطاقات ضمن مراجعة الدفعة.
- `frontend/src/features/admin/layouts/ManualMatches.tsx` يعرض مرشحي التبويب بثماني بطاقات مصدر في الصفحة ومعاينة مستقلة.
- `frontend/src/features/admin/layouts/layouts.test.tsx` يتحقق من إتاحة الربط ضمن مراجعات التخطيط.
- `frontend/src/features/admin/layouts/layouts.ts` يعرّف طلب المعاينة اليدوية ونتيجتها.
- `frontend/src/features/admin/layouts/manual.test.ts` يختبر التكرار والفئات والتبويبات وتحديث اللوحة دون بقية الدفعة.
- `frontend/src/features/admin/layouts/manual.ts` يرشّح البطاقات ويتحقق من الاختيارات ويفسر أخطاء المعاينة.
- `frontend/src/features/admin/signin/GoogleClientForm.tsx` يعرض عنوان العودة وحقول الربط.
- `frontend/src/features/admin/signin/GoogleSettings.tsx` يعرض إجراءات المدير حسب مصدر الإعداد وحالة التحقق.
- `frontend/src/features/admin/signin/SignInPage.test.tsx` يتحقق من عرض حالات الإعداد والأزرار.
- `frontend/src/features/admin/signin/SignInPage.tsx` يدمج إعداد Google مع سياسة إنشاء الحسابات والنطاقات.
- `frontend/src/features/admin/signin/googleInput.test.ts` يتحقق من مدخلات الربط.
- `frontend/src/features/admin/signin/googleInput.ts` يرسل تغييرات العميل ويحدّث حالة العرض.
- `frontend/src/features/admin/signin/signInInput.test.ts` يحدّث اختبارات تكوين سياسة الدخول.
- `frontend/src/i18n/ar.json` يضيف نصوص الدخول والربط اليدوي بالعربية.
- `frontend/src/i18n/en.json` يضيف النصوص المناظرة بالإنجليزية.
- `tools/metabase-import/src/fetch/layouts.rs` يتيح إعادة بناء هندسة البطاقة ومشاركة فئتها دون إعادة إرسال ملف المصدر.
- `docs/reports/release-280.md` يسجل الدمج وحدود الاختبار.

## اختبار الترقية والمعاينة

أنشأنا عبر واجهة البرمجة المحلية حسابًا ومشروع SQLite ولوحة بسؤالين على بناء تطوير يعلن ٢٫٧٫١. أخذنا نسخة من قاعدة الاختبار قبل تشغيل بناء ٢٫٨٫٠ بالمفتاح نفسه. بقي الدخول قائمًا. استقبلت المعاينة ملف JSON بلا مفتاح Metabase يطابق اسمًا واحدًا. ربطنا الاسم الآخر يدويًا. لم تتغير المواضع خلال المعاينات. بعد التطبيق انتقلت البطاقتان إلى العمودين ١٣ و١ بعرض ١٢ لكل منهما. بقيت معرّفات الأسئلة وصفوفها كما في النسخة السابقة، ونجح فحص سلامة SQLite.

نجحت في Chrome محليًا ٢٤ حالة لحقول إعداد Google، ونافذة الربط، ومراجعة النتيجة. شملت العربية والإنجليزية، والمظهرين، وعرضي ٣٩٠ و١٤٤٠ بكسل. راجعنا لقطات عربية عند ٣٩٠ بكسل. كان الاختبار ببيانات مصطنعة ولم يتصل بحساب Google حقيقي أو تثبيت Metabase خارجي. لم نختبر أجهزة فعلية أو متصفحات أخرى. لا ترحيل للمخطط. يلزم حفظ نسخة سابقة ومفتاحها عند الرغبة بالرجوع بعد إدخال قيم افتراضية للفلاتر.

استعدنا النسخة السابقة وشغّلنا خادم التطوير ٢٫٧٫١. كانت واجهة ذلك البناء مرتبطة بمجلد العمل الذي أُزيل، لذا تحققنا من الاسترجاع عبر طلب اللوحة من واجهة البرمجة. نجح الرد برمز ٢٠٠ متضمنًا السؤالين، ونجح فحص سلامة قاعدة البيانات. عند العودة إلى ٢٫٨٫٠ بعد دمج الأداء والقيم الافتراضية فتحنا اللوحة نفسها في المتصفح وأعدنا حالات العرض والمعاينة والتطبيق.

## الفحوص

- نجح `just check` بعد ضم `main` عند `2ebf0c1d` في `b31fd5e8`. نجح الاختبار الذاتي وقواعد المشروع و`cargo fmt --all -- --check` و`cargo clippy --workspace --all-targets -- -D warnings` و`cargo test --workspace` مع 1988 اختبارًا.
- نجحت `npm run typecheck` و`npm run lint` و`npm run test` مع 2273 اختبارًا في 295 ملفًا و`npm run build`. نجح بناء خادم التطوير مع ملف القفل و`git diff --check`.
- نجحت اختبارات الموصل المستقلة `node --test tools/mijhar-mcp/*.test.mjs` وعددها 11. المجموع 4272 اختبارًا. بلغ حجم JS وCSS المحمّلين من صفحة الدخول بضغط gzip 163836 بايت، ومع العربية 216957 ومع الإنجليزية 209957 بايت بحسب `node scripts/perf-bundle.mjs`.
- لم تتغير آلية تنفيذ الاستعلامات في الدمج. لم نعد `just mem` على macOS. وثّق مسار القيم الافتراضية قراءة 82.5 MiB بعد دقيقة على SQLite محلية مع 226 طلبًا صحيحًا، فوق حد 50 المخصص لنظام Linux. لا يشمل هذا التقرير قياس صورة Linux المنشورة أو فحص `just test-db` الحي.
- لم تُعدّل بيانات تشغيلية أو تُنقل ملفات تصدير. قياسات [الأداء](perf-280.md) على عيّنات محلية. لا نحكم من هذه الفحوص على أرقام لوحات خارجية.
