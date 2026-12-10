# تقرير مسار install-easy

الهدف: زميل عنده Docker Desktop يصل من لا شيء إلى لوحة تعمل بأمر واحد ثم المتصفح وحده. العائق في 2.1.0: حفظ كلمة مرور قاعدة من الشاشة يفشل بـ`secret_key_missing` ما لم يُكتب `SECRET_KEY` في ملف بيئة. لا مكتبة جديدة (`getrandom` موجودة)، ولا ترحيل، ولا رمز خطأ جديد.

## ما تغيّر

* `crates/bi-server/src/key_file.rs` (جديد): حين لا يُضبط `SECRET_KEY` يقرأ الخادم المفتاح من `secret.key` في مجلد `DATABASE_PATH`، وإن لم يوجد الملف أنشأه: 32 بايتاً من `getrandom`، تُكتب 64 حرفاً hex وسطراً جديداً، بـ`create_new` وصلاحيات `0600` من لحظة الإنشاء، ثم `sync_all`. إن سبق تشغيلٌ آخر إلى الإنشاء (`AlreadyExists`) قُرئ ملفه، فلا يوجد مفتاحان. كتابة فاشلة تحذف الملف الناقص حتى لا يتوقف كل تشغيل بعده. ملف تالف يوقف التشغيل برسالة تذكر مساره وتطلب استعادته من النسخة أو ضبط `SECRET_KEY`، ولا تذكر محتواه. يُقبل ما حول المفتاح من مسافات وأحرف كبيرة، فملف كُتب بـ`openssl rand -hex 32 > secret.key` يُقرأ. سطر `info` واحد في كل تشغيل يذكر المسار الكامل وأن الملف يُحفظ مع البيانات ويُنسخ وحده لأن `mijhar backup` لا يشمله، ومعه `created`. المفتاح لا يدخل السجل ولا رسالة خطأ.
* `crates/bi-server/src/main.rs`: `serve` وحده يحمّل المفتاح من الملف حين يغيب `SECRET_KEY`، قبل فتح القاعدة. `SECRET_KEY` في البيئة يغلب ولا يُقرأ الملف ولا يُنشأ. الأوامر الأخرى (`create-admin` و`set-password` و`backup`) لا تنشئ ملفاً. خطأ تشغيل جديد `KeyFile`.
* `crates/bi-server/src/backup.rs`: اختبار يثبت أن النسخة لا تحمل المفتاح، لا نصاً ولا بايتات.
* `crates/bi-server/tests/key_file.rs` (جديد): اختبار تكامل يشغّل الملف التنفيذي نفسه.
* `.gitignore` و`.dockerignore`: `secret.key`، حتى لا يُرفع مفتاح تطوير ولا يدخل سياق بناء الصورة.
* `frontend/src/i18n/en.json` و`ar.json`: تلميح حقل العنوان في شاشة إضافة القاعدة يذكر `host.docker.internal` بدل `localhost` لقاعدة على الجهاز نفسه، ورسالة `projects.secret_key_mismatch` تقول "مفتاح الخادم (SECRET_KEY أو الملف secret.key)" لأن تغيّر المفتاح صار ممكناً بضياع الملف أيضاً.
* `README.md` و`README.ar.md`: البدء السريع أمر واحد بلا ملف إعدادات، ثم `http://localhost:8080` (والتنبيه أن `127.0.0.1` عنوان آخر يُرفض)، ثم صفحة الإعداد، ثم إضافة القاعدة من `/settings/databases`، وتنبيه `host.docker.internal`.
* `docs/deploy/install.md`: أُعيد ترتيبه. 1 على جهازك بأمر واحد، 2 على خادم بملف إعدادات وHTTPS و`PUBLIC_URL`، 3 جدول المتغيرات (`SECRET_KEY` اختياري وما يحدث بدونه، وكل المتغيرات اختيارية)، 4 systemd، 5 البناء من المصدر، 6 أول مدير، 7 HTTPS، 8 الدخول بـOIDC، 9 ما يُنسخ احتياطياً (جديد)، 10 التحديث. وسطر Linux بلا Docker Desktop: `--add-host=host.docker.internal:host-gateway`.
* `docs/deploy/backup.md`: المفتاح في "ما ليس في النسخة" مع أمر نسخه، وفي الاستعادة على جهاز جديد (systemd وDocker)، وقسم Docker يشير إلى القسمين 1 و2 ويستعمل صورة `ghcr.io/xjoc/mijhar:latest`.
* `.env.example`: تعليق `SECRET_KEY` يقول إن تركه فارغاً يعني ملف المفتاح.
* `deploy/mijhar.service`: تعليق `StateDirectory` يذكر `secret.key`.
* `docs/progress.md`: سطر المسار.

## الاختبارات

وحدة في `key_file.rs`: `the_file_sits_beside_the_database`، `the_first_call_makes_a_key_the_next_reads_the_same_one` (ما يُشفَّر بالأول يُفتح بالثاني)، `two_folders_get_two_different_keys`، `only_the_owner_can_read_the_file` (`0600`)، `a_file_made_first_by_another_start_is_the_one_used` (فرع السباق)، `a_key_written_by_hand_reads_with_whitespace_and_capitals`، `a_damaged_file_is_refused_by_name_and_left_as_it_is` (فارغ، قصير، 63 و66 حرفاً، مسافة في الوسط، بايتات غير UTF-8)، `a_missing_folder_fails_naming_the_file_and_creates_nothing`، `the_key_stays_out_of_the_log`.

وفي `backup.rs`: `the_key_file_stays_out_of_the_copy`.

تكامل في `tests/key_file.rs` (الملف التنفيذي على منفذ 0): `the_first_start_makes_the_key_file_and_the_next_one_reads_it` (الملف `0600`، والمفتاح ليس في السجل، والسجل يذكر المسار، والتشغيل الثاني لا يغيّره)، `secret_key_from_the_environment_wins_and_no_file_is_made`، `a_damaged_key_file_stops_the_start_and_names_the_file` (exit غير صفري، والرسالة تذكر المسار، والملف كما هو، والقاعدة لم تُنشأ).

## التجربة الكاملة في Docker

صورة بُنيت من الفرع (`docker build`، 182 MB)، وشُغّلت بأمر README حرفياً إلا الاسم والـvolume والصورة والمنفذ المحجوز (`-p 127.0.0.1:8291:8080`)، بلا ملف إعدادات، وvolume جديد. الطلبات تحمل `Origin: http://localhost:8080` كما يرسلها المتصفح من العنوان الافتراضي. MySQL 8.4 في حاوية على 33631 فيها جدول ومستخدم قراءة بكلمة مرور فيها `!@:#`.

1. `/api/v1/auth/methods`: `{"setup":true,"oidc":false}`.
2. `POST /api/v1/auth/setup` كما تفعل صفحة الإعداد: 201 وكوكي الجلسة.
3. إضافة القاعدة من الـAPI بالحقول وكلمة المرور، والعنوان `host.docker.internal`: 201 و`has_password: true`. اختبار الاتصال: `{"ok":true}`.
4. مجلد ولوحة وبطاقة جدول SQL ثم تشغيلها: `{"columns":["city","total"],"rows":[["Jeddah","80.00"],["Riyadh","162.75"]],"truncated":false}`.
5. في الـvolume: `secret.key` بصلاحيات `600` ومالكه `10001:10001` وطوله 65 بايتاً. السجل فيه سطر المسار مع `created=true`، والمفتاح ليس فيه.
6. `mijhar backup` بأوامر `backup.md`: النسخة لا تحمل المفتاح نصاً ولا بايتات.
7. `docker restart`: اختبار الاتصال ينجح، والبطاقة تعيد الصفوف نفسها، والسجل `created=false`.
8. `docker rm -f` ثم الأمر نفسه على الـvolume نفسه (طريق التحديث): البطاقة تعمل، والمفتاح لم يتغير.
9. خطوات الاستعادة الجديدة في `backup.md` على volume جديد آخر: الخادم الجديد أنشأ مفتاحاً مختلفاً، ثم وُضعت النسخة والمفتاح المنسوخ بالأوامر المكتوبة، فعملت البطاقة بكلمة المرور القديمة.

حُذفت بعدها الحاويات الثلاث والـvolumes وصورة الاختبار ومراحل بنائها وصور الأساس الثلاث التي سحبها البناء (`rust` و`node` و`debian`، ولم تكن على الجهاز قبله).

## بوابة الجودة (البند د)

* `just check` قبل `git merge main`: نجح. check-rules (والاختبار الذاتي)، و`cargo fmt --check`، و`cargo clippy --workspace --all-targets -D warnings`، و`cargo test --workspace`: 1641 اختباراً ناجحاً، صفر فاشل، صفر متجاهل. الواجهة: typecheck وlint، و1913 اختباراً في 249 ملفاً، وbuild.
* `just check` بعد `git merge main` (جاء بوثائق الخطة ومسارات الأسئلة فقط، بلا تعارض): نجح بالأرقام نفسها، 1641 اختبار Rust و1913 اختبار واجهة.
* `just mem` لم يُشغَّل: التغيير في الإقلاع وحده (قراءة ملف من 65 بايتاً)، ولا يمس مسار الاستعلام.

## قرارات وافتراضات

* اسم الملف `secret.key` في مجلد القاعدة، لا اسماً مشتقاً من اسم القاعدة، كما في الطلب.
* المفتاح يُحمَّل قبل فتح القاعدة: ملف تالف يوقف التشغيل قبل أي ترحيل.
* `Option<SecretKey>` و`secret_key_missing` بقيا كما هما. الخادم لا يصل إليهما الآن، لكن حذفهما يمس ملفات كثيرة (الأخطاء والاستعلام وشاشة الإدارة واختباراتها) في وقت يعمل فيه مسار الأسئلة المحفوظة، والطلب لم يطلبه.
* الخادم لا يحذّر حين ينشئ مفتاحاً جديداً وفي القاعدة كلمات مرور محفوظة (نسخة استُعيدت بلا مفتاحها مثلاً). الشاشة تعرض `secret_key_mismatch` برسالتها المعدّلة، والوثائق تشرح الحالة.
* التجربة على Colima لا Docker Desktop (هذا ما على الجهاز). `host.docker.internal` يُحلّ فيه إلى الجهاز المضيف كما في Docker Desktop.

## مفتوح للمدير

1. **الصورة `latest` الآن 2.1.0 ولا تحمل هذا التغيير.** README الجديد يَعِد بحفظ كلمة المرور بلا ملف إعدادات، وهذا لا يصح للزملاء حتى يُنشر إصدار جديد (2.1.1 مثلاً) من `main`. لم أدفع ولم أنشر شيئاً.
2. **`PROJECT_PLAN.md` يخالف الكود الآن** ولم أعدّله لأنه خارج حدود المسار: السطر 323 ("بمفتاح `SECRET_KEY` من البيئة")، و326 (بلا `SECRET_KEY` يُرفض الحفظ)، و1051 ("لا يُكتب في أي ملف يكتبه مِجهَر")، و1954 إلى 1959 (بلا `SECRET_KEY`)، و2622 و2623. القرار الجديد: بلا `SECRET_KEY` يُنشأ `secret.key` بجانب القاعدة بـ`0600`، والمتغير يغلبه، والملف خارج `mijhar backup`.
3. `docs/deploy/local-trial.md` السطر 5 يشير إلى "`install.md` القسم 1" لأدوات البناء، وكان خطأً قبل هذا المسار (أدوات البناء الآن في القسم 5). لم أعدّله.
4. القرص: بقي 4.6 GB حراً بعد التنظيف. ملف قرص Colima لا يصغر وحده بعد حذف الصور.
5. لم أجرّب الواجهة بالنقر في متصفح. صفحة الإعداد وإضافة القاعدة جُرّبتا بطلبات الـAPI نفسها التي ترسلها الصفحتان.
