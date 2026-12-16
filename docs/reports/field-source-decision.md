# مِجهَر ٢٫١١ | قرار تعليق المصدر

## خلاصة المدير

تمنع قرارات استعمال القاعدة وقراءة SQL وكتابته المصدر المعلّق أو ذا المراجعة غير الصالحة حتى للمدير ولو حضرت منحة كاملة. اجتازت الشريحة ٣٤ اختبارًا موجّهًا. بقيت المراجعة والتسجيل والمزامنة والبوابة الكاملة للمدير. لم أكتب في Git أو أدمج أو أنظف الهدف أو أشغّل خادمًا.

## الملفات

- `crates/bi-store/src/models.rs` أضفت إلى UserPermissions خريطة داخلية بمدخل واحد لكل مصدر محمي، بلا تسلسل JSON.
- `crates/bi-store/src/repos/permissions.rs` أعدت حالة المصادر بمعزل عن عضوية الدور ضمن عبارة SQLite نفسها، مع إبقاء شروط المنح العامة وترتيبها وقراءة المعرّف والحالة فقط للمصادر.
- `crates/bi-store/tests/field_permissions.rs` اختبرت غياب الدور والتراجع عن المعاملة وبقاء الحماية بعد آخر منحة وتلف المراجعة وإصلاحها وغياب أسماء الاختيار عن تمثيل الصلاحيات.
- `crates/bi-server/src/rbac.rs` طبقت المنع في uses_database وwrites_sql وreads_sql واختبرت المدير والباني والعودة وقيود البناء واستقلال المصدر الآخر.
- `crates/bi-store/tests/role_permissions.rs` هيأت خريطة فارغة في التوقع القديم.
- `crates/bi-store/tests/roles_migration.rs` هيأت خريطة فارغة في توقعات الترحيل.
- `docs/reports/field-source-decision.md` وثقت التنفيذ والفحص وحدود القرار.

## أدلة الفحص المحلي

قبل التصحيح فشل protection_without_a_grant_tracks_the_transaction لتطابق اللقطتين عند التعليق، وفشل blocked_source_overrides_admin_and_full_grants_until_reviewed لسماح uses_database للمدير. بعد التصحيح نجح الاختباران ضمن الفحوص الآتية ببيانات اصطناعية ودون شبكة.

- نجح rustfmt --edition 2024 --config skip_children=true --check للملفات الستة.
- نجح cargo test --locked -p bi-store --test field_permissions --test roles_migration --test role_permissions بواقع ٦ و٢ و٨ اختبارات على الترتيب.
- نجح cargo test --locked -p bi-server --bin mijhar rbac:: بعدد ١٨ اختبار وحدة.
- نجح cargo clippy --locked مع -D warnings لأهداف اختبارات المخزن الثلاثة وللهدف bi-server --bin mijhar. لم يشمل Clippy اختبارات وحدة الخادم.
- لم أشغّل cargo fmt --all -- --check أو cargo clippy --workspace --all-targets -- -D warnings أو cargo test --workspace أو npm run typecheck أو npm run lint أو npm run build أو just check أو just mem. اقتصر التكليف على الفحص الموجّه دون تشغيل التطبيق.

## حدود القرار

غياب مدخل المصدر يبقي السلوك القديم. السليم يتطلب suspended = 0 وsource_revision > 0، وكل حالة أخرى في الصف محجوبة. جمع الحالتين المانعتين مقصود لاتحاد القرار. لا تمنح selected استعمالًا عامًا ولا تسمح builder_only بكتابة SQL أو قراءته للباني. بقيت قراءة المدير عند غياب معرّف القاعدة كما كانت.

يفترض القرار أن المستدعي يمرر اللقطة الصحيحة ومعرّف المصدر. لم يتغير run_check أو تشغيل اللوحات. تبقى لشرائح لاحقة تبعيات اللوحات والأسئلة والبطاقات والتفاصيل والفلاتر، وإسقاط الحقول المختارة في المحرك والتصدير، والروابط العامة والبريد والمساعد، وإعادة التحقق قبل الكاش والتنفيذ وبعد الانتظار وقبل التسليم. لم يتغير التفعيل أو الترحيلات أو عقود الشبكة. لا أسئلة مفتوحة داخل الشريحة.
