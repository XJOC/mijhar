# المسار: server-password

| | |
| --- | --- |
| المرحلة | الإصدار الثاني، سهولة التثبيت: الإعداد الأول والدخول بكلمة مرور، الخادم (الخطة 2.21) |
| الفرع | `track/server-password` |
| الـworktree | `../mijhar-wt/server-password` |
| يعتمد على | `main` بعد commit الخطة 2.21 |
| يعمل بالتوازي مع | `design-setup` (لا يمس الكود) |

## الهدف
اليوم لا يدخل أحد مِجهَر بلا مزود OIDC، والمدير الأول يُنشأ بأمر في الطرفية. بعد هذا المسار: الخادم يقبل إعداداً أول من المتصفح ودخولاً بكلمة مرور، والواجهة تُبنى عليه في مسار لاحق.

**العقد:** `PROJECT_PLAN.md` القسم 6 (`005_passwords.sql`)، والقسم 8 فقرة "الإعداد الأول والدخول بكلمة مرور (الخطة 2.21)"، والقسم 3 سطر "كلمات المرور والأسرار". لا تغيّر العقد. إن وجدت فيه ما لا يعمل، توقف واكتب السبب في التقرير.

## الشرائح (اختبار فاشل أولاً في كل واحدة)
1. **المكتبة والترحيل:** `argon2` في `[workspace.dependencies]` بأقل ميزات تلزم (سطر جديد فقط، AGENTS.md و-4)، وسطر `cargo argon2` في `scripts/approved-deps.txt`. الترحيل `005_passwords.sql` كما في العقد، ومستودع المستخدمين في `bi-store` يقرأ `password_hash` ويكتبه، و`has_password` في شكل User.
2. **الـhash:** وحدة واحدة في `bi-server` (لا مكان ثانٍ): المعاملات من العقد، و`Semaphore` بخانة واحدة مع انتظار 5 ثوانٍ، والتحقق بزمن ثابت، والـhash الوهمي لبريد غير موجود. الحساب في `spawn_blocking` حتى لا يوقف خيطي العمل.
3. **المسارات:** `GET /auth/methods`، و`POST /auth/setup` (معاملة `BEGIN IMMEDIATE`؛ اختبار لطلبين متزامنين ينتج مديراً واحداً)، و`POST /auth/password`، و`PUT /admin/users/:id/password`. الجلسة والكوكي بالدوال الموجودة لـOIDC، لا نسخة ثانية. فحص Origin على الطلبات الثلاثة التي تغيّر شيئاً.
4. **العدّاد:** `moka` بحد 1000 بريد وعمر 15 دقيقة، وتصفير عند النجاح. اختبار للمحاولة السادسة (`429` ولو صحّت الكلمة).
5. **رموز الخطأ الجديدة:** `invalid_credentials` و`too_many_attempts` و`password_too_short` و`server_busy`، كل واحد في مكانه الوحيد لبناء الأخطاء، مع سطر ترجمته `errors.<code>` في `ar.json` و`en.json` (AGENTS.md و-4). إن وُجد رمز قائم لامتلاء الخادم فاستعمله بدل `server_busy` واكتب ذلك في التقرير.
6. **الأمر:** `mijhar set-password <email>` يقرأ سطراً واحداً من stdin. يُضاف بجانب `create-admin` في `cli.rs`.
7. **الذاكرة:** `scripts/mem-load.sh` يضيف طلبات `POST /auth/password` (صحيحة وخاطئة) إلى الخليط، ثم `just mem`. سجّل RSS قبل وبعد، وذروة hash واحدة يجب ألا تزيد الذروة أكثر من 9 MB تقريباً.

## الملفات المسموح تعديلها
* `crates/bi-store/migrations/005_passwords.sql` (جديد)، و`crates/bi-store/src/**` (مستودع المستخدمين وما يلزمه).
* `crates/bi-server/src/auth/**` و`crates/bi-server/src/routes/admin/**` و`crates/bi-server/src/cli.rs` و`crates/bi-server/src/main.rs` و`crates/bi-server/src/state.rs` و`crates/bi-server/src/error.rs` و`crates/bi-server/Cargo.toml`، واختباراتها.
* `Cargo.toml` في الجذر (سطر `argon2` فقط) و`Cargo.lock`، و`scripts/approved-deps.txt` (سطر واحد).
* `frontend/src/i18n/ar.json` و`frontend/src/i18n/en.json`: سطور `errors.<code>` الجديدة فقط.
* `frontend/src/api/types.ts` أو مكان نوع User في الواجهة: حقل `has_password` فقط، حتى لا ينكسر typecheck.
* `scripts/mem-load.sh` و`scripts/mem-check.sh` إن لزم.
* `docs/deploy/install.md`: فقرة "First admin" تذكر صفحة الإعداد و`set-password`. لا غيرها.
* `docs/reports/server-password.md`.

**الممنوع:** لا تلمس شاشات الواجهة (مسار `web-password` بعد التصميم). لا مكتبة غير `argon2`.

## الفحوص
* `just check` كاملاً (`export CARGO_TARGET_DIR="$PWD/target"`).
* `just mem` بقاعدة MySQL مؤقتة على المنفذ 33461 (حاوية باسم `mijhar-sp-mem-mysql`)، وتُحذف بعده مع `target/release`.
* `just test-db` لا يلزم إلا إن لمست كود المحرك.

## الإغلاق
كما في `AGENTS.md` البند و: دمج `main`، ثم `just check`، ثم `--ff-only`، ثم حذف `target/` وحاوياتك، والتقرير بالعربية في `docs/reports/server-password.md` قبل الدمج.
