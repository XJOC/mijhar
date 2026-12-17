# فصل التصفّح عن تأليف الأسئلة وكتابة SQL

فصلت قرار التأليف عن التصفّح في مساري البناء. يبقى التصفّح المحدّد مغلقًا. عند إضافة تصفّح الأعمدة لاحقًا يجب إبقاء منح selected خارج قائمة databases التي يعتمد عليها التأليف، لأن المخزن لا يضع فيها للمصدر المحمي إلا منح all الصالحة.

## الملفات

- `crates/bi-server/src/rbac.rs` يجمع شروط المصدر والمنحة في قرار بحسب الفعل ويضيف authors_questions، ويشترط writes_sql المنحة الكاملة لغير المدير.
- `crates/bi-server/src/routes/build.rs` يستعمل BuildUser.uses قرار التأليف ويستدعيه used_database عند تحميل القاعدة.
- `crates/bi-server/src/routes/access.rs` يشترك المساران في قراءة واحدة وإخفاء الغياب عن غير المدير برمز 403، مع بقاء توقيع used_project وقرار التصفّح للمتصفح.
- `crates/bi-server/src/routes/build_tests/mod.rs` يسجّل وحدة اختبارات الحقول.
- `crates/bi-server/src/routes/build_tests/field_access.rs` يختبر الأسئلة والبطاقات ومعاينة المدير ببيانات SQLite اصطناعية داخل العملية، ويغطي selected وغياب المنحة والمعرّف المفقود ومستويي all وتعليق المصدر.
- `docs/reports/field-authoring-rights.md` يسجل النتائج والحدود.

## الفحوص

- استبعد المخزن selected أصلًا. لكشف الاقتران قبل الإصلاح سمحت مؤقتًا في بناء الاختبار فقط بتصفّح مصدر Ready. فشل النفي في BuildUser.uses قبل الفصل ونجح الاختباران بعده مع المحاكاة نفسها. أزلت المحاكاة قبل الفحص النهائي.
- نجح rustfmt --check على ملفات Rust الخمسة مع edition 2024 وskip_children=true.
- نجح ٤١ اختبارًا بلا إخفاق باستخدام `cargo test --offline --locked -p bi-server --bin mijhar -- rbac:: routes::build_tests::field_access routes::build_tests::builder_grants routes::build_tests::databases routes::build_tests::preview routes::build_tests::sql`.
- في المحاولة الأولى صححت إعداد selected ليتطلب builder_only. أعاد إنشاء سؤال منظّم للمدير على مصدر معلّق 422 بدل 403 حين كان مسار المدير يتجاوز فحص البناء. اختبرت منع المدير في المعاينة هنا. تغيّر ملف admin/questions.rs أثناء العمل خارج تعديلاتي وأضاف فحصًا للمدير. نجح اختباره المستقل admin_cannot_create_on_suspended_source على سؤال SQL. لم أعد اختبار حفظ السؤال المنظّم للمدير بعد التغيير الخارجي. على المدير فصل الفروق المتزامنة عند التسجيل.
- لم أشغّل cargo fmt --all -- --check أو cargo clippy أو cargo test --workspace أو npm run typecheck أو npm run lint أو npm run build أو just check أو just mem. البوابة الشاملة للمدير. لم أستخدم Git أو مصدرًا حيًا أو خادمًا.

## الحدود

لا تغيير للمحرك أو تنفيذ الاستعلامات أو الترحيلات أو الواجهة أو سلوك المنح القديمة. لا تثبت هذه الشريحة حجب كامل المحتوى متعدد المصادر أو إعادة التحقق قبل التسليم. لا يُستنتج من نجاح المعاينة أن كل مسارات حفظ المدير تمرّ بقرار BuildUser.used_database.
