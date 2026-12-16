# بصمة صلاحيات الجلسة للمستخدم

أُنجز النطاق في شجرة العمل المحجوزة. يرسل GET /auth/me بصمة ثابتة للمقارنة مع ترويسة `Cache-Control: private, no-store`. تتغيّر البصمة بتغيّر الجلسة أو الدور أو مراجعة الوصول العامة. لا تمنح البصمة أي صلاحية. يبقى فحص الردود أثناء الطيران وإبطال كاش الواجهة لمرحلة لاحقة.

## الملفات

- `crates/bi-store/src/repos/sessions.rs` يقرأ الجلسة غير المنتهية والحساب النشط والدور ومراجعة الحقول في جملة SQLite واحدة مع مشاركة شرط الجلسة المعتاد.
- `crates/bi-server/src/auth/session.rs` يوحّد رفض جلسات المساعد ويشتق البصمة باستخدام SHA-256 وبادئة مخصصة ومدخلات ثابتة الطول تشمل تجزئة الجلسة ومعرّف الحساب والدور وصفة المدير والمراجعة.
- `crates/bi-server/src/auth/mod.rs` يخصّ رد المستخدم الحالي بالحقل والترويسة ويختبر الشكل الكامل مع إبقاء عقد الدخول.
- `crates/bi-server/src/auth/revision_tests.rs` يختبر الثبات والتغيّر المستقل وخصوصية الرد ورفض استعمال البصمة كجلسة وتعطيل الحساب.
- `crates/bi-server/src/auth/signin/tests.rs` يتحقق من غياب البصمة عن رد الإعداد.
- `frontend/src/api/types.ts` يضيف الحقل النصي الاختياري إلى Me للتوافق مع الردود القديمة والدخول والإعداد.
- `docs/reports/field-auth-revision.md` يوثّق النتائج والحدود.

## الفحوص الموجّهة

- قبل التصحيح فشل `auth::tests::me_matches_the_contract_shape` لغياب الحقل.
- بعد التصحيح نجح `cargo test --locked -q -p bi-server --bin mijhar -- auth::tests:: auth::session:: auth::signin::tests:: auth::revision_tests::` بعدد ٣١ اختبارًا على مخزن اصطناعي وطلبات داخل العملية.
- نجح `rustfmt --check --edition 2024 --config skip_children=true` للملفات الخمسة المعدّلة في Rust.
- نجح `cargo clippy --locked -q -p bi-store --lib -p bi-server --bin mijhar -- -D warnings`.
- نجح ESLint على `src/api/types.ts` ونجح فحص الملف بواسطة `tsc --ignoreConfig --noEmit --strict --skipLibCheck --target ES2022 --module ESNext --moduleResolution bundler` من داخل الواجهة.
- لم أشغّل `cargo fmt --all -- --check` أو Clippy الشامل أو `cargo test --workspace` أو `npm run typecheck` أو `npm run lint` أو `npm run build` أو `just check`. لم أشغّل `just mem` ولم أعدّل مسار الاستعلامات.

## حدود المراجعة

البصمة لا ترسل رقم المراجعة أو معرّف الجلسة أو قيمته المخزنة. الاشتقاق بلا مفتاح خادم مستقل، لذا يمكن لمن يملك الكوكي نفسها ويعرف بقية المدخلات اختبار تخمينات لرقم المراجعة محليًا. إذا كان المطلوب إخفاء العداد حتى عن حامل الكوكي، فيلزم قرار بشأن سرّ ثابت متاح لكل تثبيت. لم أضف تبعيات أو إعدادات.

لم أشغّل خادمًا أو متصفحًا أو مصدرًا حيًا. تركت الهدف والملفات في الشجرة دون كتابة Git أو دمج. يتولى المدير مراجعة الفروق والتسجيل والمزامنة والبوابة الكاملة.
