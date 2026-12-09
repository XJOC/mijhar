# تقرير: server-password

## ما تغيّر
* `Cargo.toml` (الجذر): سطر `argon2` جديد بميزتي `alloc` و`password-hash` فقط؛ `Cargo.lock` تبعاً.
* `scripts/approved-deps.txt`: سطر `cargo argon2`.
* `crates/bi-store/migrations/005_passwords.sql`: عمود `users.password_hash` كما في العقد.
* `crates/bi-store/src/models.rs`: حقل `password_hash` في `User`.
* `crates/bi-store/src/repos/users.rs`: `set_password_hash` (يحذف جلسات المستخدم إلا جلسة الطالب في المعاملة نفسها)، و`create_first_admin` (`BEGIN IMMEDIATE`)، و`is_empty`.
* `crates/bi-store/tests/users_sessions.rs`: اختباران (الـhash وحذف الجلسات، وإنشاء مدير واحد عند طلبين متزامنين).
* `crates/bi-server/Cargo.toml`: `argon2.workspace = true`.
* `crates/bi-server/src/auth/password.rs` (جديد): قواعد الكلمة (10 إلى 128 حرفاً)، و`is_email` (انتقل من `admin/users.rs` ليبقى مكاناً واحداً)، و`Hasher`: argon2id بـ9 MiB و4 دورات وخيط واحد، `Semaphore` بخانة واحدة وانتظار 5 ثوانٍ ثم `server_busy`، الحساب في `spawn_blocking` والخانة تبقى محجوزة حتى انتهاء الحساب ولو سقط الطلب، وhash وهمي لمن لا كلمة له.
* `crates/bi-server/src/auth/attempts.rs` (جديد): عدّاد `moka` بحد 1000 بريد وعمر 15 دقيقة، 5 محاولات ثم `429`، يصفَّر عند النجاح.
* `crates/bi-server/src/auth/signin.rs` (جديد): `GET /auth/methods` و`POST /auth/setup` و`POST /auth/password` مع اختباراتها (بما فيها طلبا إعداد متزامنان، والمحاولة السادسة، وتطابق رد كل أنواع الفشل).
* `crates/bi-server/src/auth/mod.rs`: تسجيل المسارات، و`MeResponse` من `User` (مكان واحد لشكل `/auth/me`).
* `crates/bi-server/src/auth/session.rs`: `current_stored_id` لجلسة الطالب.
* `crates/bi-server/src/test_support.rs`: حقل `retry_after` في `Sent`.
* `crates/bi-server/src/state.rs`: `hasher` و`attempts` في `AppState`.
* `crates/bi-server/src/error.rs`: ترويسة `Retry-After` على `429` (ثوانٍ باقية، تُقرَّب لأعلى، مع اختبار)؛ وكذلك `InvalidCredentials` (401) و`TooManyAttempts` (429) و`PasswordTooShort` (422) و`ServerBusy` (503)، مع اختباراتها. لا رمز قائم لامتلاء الخادم، فاستُعمل `server_busy`.
* `crates/bi-server/src/routes/admin/mod.rs` و`users.rs`: `PUT /admin/users/:id/password` (204)، و`has_password` في User.
* `crates/bi-server/src/cli.rs` و`main.rs`: الأمر `mijhar set-password <email>`: يقرأ سطراً من stdin قبل فتح قاعدة البيانات، بقواعد الكلمة نفسها، ويحذف كل الجلسات. مستخدم غير موجود: رسالة وexit غير صفري.
* `frontend/src/i18n/ar.json` و`en.json`: أربعة أسطر `errors.<code>`.
* `frontend/src/api/types.ts`: حقل `has_password`. وتعديل سطر واحد في `frontend/src/features/admin/users/userInput.test.ts` (ملف خارج القائمة المسموحة) لأن الحقل الجديد إلزامي في النوع وبدونه ينكسر typecheck.
* `scripts/mem-load.sh` و`scripts/mem-check.sh`: 4 دخول صحيح و6 دخول خاطئ (بريد غير موجود لكل طلب) في الخليط، وعدد الطلبات 150.
* `docs/deploy/install.md`: فقرة "First admin" تذكر صفحة الإعداد و`set-password`.

## نتائج الفحوص
* `just check` كاملاً (fmt وclippy وtest وtypecheck وlint وbuild وcheck-rules): نجح بعد دمج `main` الأول، وأُعيد بعد الدمج الأخير (النتيجة في آخر سطر من هذا القسم).
* `just mem 20` (هدوء 20 ثانية بدل 60) على macOS بـMySQL 8.4 مؤقتة على 33461: كل الإجابات المتوقعة صحيحة (signin 4 من 4 بـ200، signinbad 6 من 6 بـ401، وبقية الأصناف كما كانت). الرقم الرسمي للحد (50 MB) يُقاس على Linux ولم يُشغَّل (`just mem-linux` لم يُشغَّل). أرقام macOS اتجاه فقط:
  * قبل (الخليط القديم): بعد الحمل 56.5 إلى 61.9 MB، بعد الهدوء 11.5 MB.
  * بعد (مع الدخول): بعد الحمل 66.7 إلى 67.3 MB، بعد الهدوء 11.7 إلى 12.2 MB.
  * بدء الخادم 12.3 MB. القفزة بعد الحمل تتفاوت بين التشغيلات نفسها بنحو 5 MB على macOS، فلا يُستنتج منها أكثر من أن hash واحدة (9 MiB) لا تُبقي أثراً بعد الهدوء.
* `just test-db`: لم يُشغَّل (لا تغيير في المحرك).
* الحاوية `mijhar-sp-mem-mysql` حُذفت و`target/release` حُذف.

## افتراضات وأسئلة مفتوحة
* العدّاد يحسب المحاولة قبل فحصها (لا بعده) حتى لا تمر طلبات متوازية من تحت الحد؛ ثمنه أن 5 طلبات دخول متزامنة صحيحة لبريد واحد كلها مسموحة، والسادسة المتزامنة تُرفض. المحاولة التي رُفضت بـ`429` لا تُحسب مرة ثانية.
* حين يمتلئ العدّاد (1000 بريد) قد يرفض moka تسجيل بريد جديد بدل طرد قديم؛ الحد مكتوب والذاكرة محدودة، والهجوم بآلاف البريدات الوهمية لا يوسّع الذاكرة.
* `Debug` لـ`User` يطبع `password_hash` إن طُبع المستخدم؛ لا يُطبع في أي سجل حالياً.
* الإعداد الأول مفتوح لأول من يصل قبل المدير؛ ذُكر ذلك في `install.md`.
