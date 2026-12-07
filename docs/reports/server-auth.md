# تقرير الإغلاق: مسار server-auth

المسار اكتمل ودُمج في `main` بـ`--ff-only` (آخر commit: `820af3b`)، و`just check` نجح كاملاً بعد الدمج. الشرائح الخمس منتهية، ولكل شريحة commit.

## الملفات
* `Cargo.toml`: أضفت أربعة سطور جديدة تحت `[workspace.dependencies]`: `axum-extra` (ميزة `cookie` فقط)، و`clap`، و`getrandom`، و`openidconnect` (rustls فقط).
* `crates/bi-server/Cargo.toml`: اعتماد على `bi-store`، وميزة `dev-login`.
* `src/config.rs`: يقرأ مسار القاعدة، و`PUBLIC_URL` (أصل فقط بلا مسار)، وإعدادات OIDC، و`ALLOWED_EMAIL_DOMAINS`.
* `src/error.rs`: `AppError`، وجسم الخطأ دائماً `{ "code": "..." }`. الحالات: `401 unauthenticated` و`403 forbidden`، و`StoreError` يتحول عبر `code()`.
* `src/state.rs` (جديد): `AppState` يحمل الـpool والإعدادات.
* `src/main.rs`: يفتح القاعدة عند الإقلاع، ويشغّل مهمة التنظيف، ويستقبل أمر `create-admin`.
* `src/routes/mod.rs`: مسارات `/auth`، وفحص `Origin` على كل `/api/v1`.
* `src/auth/cookie.rs` (جديد): المكان الوحيد الذي تُبنى فيه الكوكي (`HttpOnly` و`Secure` و`SameSite=Lax`).
* `src/auth/session.rs` (جديد): معرّف جلسة من 32 بايت، والمستخرج `CurrentUser`، وبدء الجلسة وإنهاؤها.
* `src/auth/origin.rs` (جديد): يرفض كل طلب غير `GET` و`HEAD` إن كان `Origin` غائباً أو مختلفاً.
* `src/auth/mod.rs` (جديد): `GET /auth/me` و`POST /auth/logout`، مع اختبارات المسارات.
* `src/auth/identity.rs` (جديد): فحص state وnonce و`email_verified` والنطاق، وقواعد ربط الحساب الثلاث.
* `src/auth/oidc.rs` (جديد): `start` و`callback` مع PKCE، والكوكي المؤقتة (10 دقائق) تُحذف في الحالتين.
* `src/auth/dev_login.rs` (جديد): `GET /auth/dev-login?email=`، مع `compile_error!` في بناء release.
* `src/rbac.rs` (جديد): قاعدة القسم 6 كدوال صافية.
* `src/cli.rs` (جديد): الأمر `mijhar create-admin --email`.
* `src/cleanup.rs` (جديد): `tokio::spawn` يعمل عند الإقلاع ثم كل ساعة.
* `src/test_support.rs` (جديد): أدوات مشتركة للاختبارات.
* `.env.example`: سطور جديدة موثّقة بالعربية، بلا أسرار.

## الفحوص
* `cargo fmt --all -- --check`: ناجح.
* `cargo clippy --workspace --all-targets -- -D warnings`: ناجح، بالميزة `dev-login` وبدونها.
* `cargo test --workspace`: ناجح، 147 اختباراً منها 48 في `bi-server` (46 بلا `dev-login`).
* `npm run typecheck` و`lint` و`build`: ناجحة (بعد `npm ci`).
* `cargo build --release -p bi-server --features dev-login`: يفشل كما هو مطلوب، والناتج: `error: the 'dev-login' feature is for debug builds only` عند `auth/dev_login.rs:6`.
* `just mem 5` (على macOS، يبيّن الاتجاه فقط): الذاكرة 2.4 MB قبل المسار و10.4 MB بعده، والحد 50 MB. الزيادة غالباً من فتح SQLite والـmigrations.
* الحجم: أكبر ملف `oidc.rs` بـ329 سطراً (مع الاختبارات)، ولا دالة فوق 60 سطراً.

## قرارات اتخذتها
1. **مدة الجلسة 7 أيام** ثابتة، لأن الخطة لا تحددها.
2. **OIDC اختياري:** بلا `OIDC_CLIENT_ID` و`OIDC_CLIENT_SECRET` يتعطل الدخول بـOIDC، حتى يعمل `just mem` بلا إعداد.
3. **أخطاء الدخول تعود بتحويل** إلى `/login?error=<code>` لا بـJSON، لأن `start` و`callback` تنقّل في المتصفح.
4. **الاكتشاف (discovery) عند كل دخول** بلا كاش، فلا يتعطل الدخول حين يغيّر المزود مفاتيحه.
5. **لم أضف `reqwest` مباشرة:** استعملت `openidconnect::reqwest`، حتى لا يختلف الإصداران. وتأكدت أن لا OpenSSL ولا native-tls في الشجرة.
6. **`rbac.rs` غير مستعمل في الإنتاج بعد**، فعليه `expect(dead_code)` مع سبب. سيظهر تحذير تلقائياً حين يستعمله مسار server-admin، وعندها يُحذف السطر.
7. **حل تعارض `Cargo.lock`** أبقى سطور الطرفين بالإصدارات نفسها التي في `main`.

## أسئلة مفتوحة وعمل لمسارات أخرى
* **الواجهة:** `LoginPage` لا يقرأ `?error=` بعد. والمفاتيح الناقصة في `ar.json`: `errors.oidc_not_configured` و`oidc_invalid_state` و`oidc_invalid_nonce` و`oidc_failed` و`email_not_verified` و`email_domain_not_allowed` و`user_not_allowed` و`account_linked_elsewhere` و`internal`.
* **Safari على `http://localhost`** لا يحفظ كوكي `Secure`. Chrome وFirefox يحفظانها.
* **معرّف الجلسة يُخزَّن كما هو** في SQLite، بلا hash، لأن مكتبة hash ليست في القسم 3.
* **الاسم من المزود لا يُحفظ:** لا توجد في `bi-store` دالة لتحديث اسم المستخدم.
* **`justfile`** ليس من ملفات المسار. للتطوير: `cargo run -p bi-server --features dev-login`.

لم أحذف الـworktree `../mijhar-wt/server-auth` ولا `target/` الخاص به، لأن التنظيف من عمل المدير.
