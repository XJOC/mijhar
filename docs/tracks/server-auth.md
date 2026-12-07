# المسار: server-auth

| | |
| --- | --- |
| المرحلة | 2 (جزء `bi-server`) |
| الفرع | `track/server-auth` |
| الـworktree | `/Users/omar/Desktop/OmarProjects/mijhar-wt/server-auth` |
| يعتمد على | `store` (مدموج) |
| يفتح الطريق لـ | مسار `server-admin` (مسارات الإدارة و`/workspace/tree`) |

## الهدف
الدخول والجلسات في الخادم: OIDC، وكوكي الجلسة، وفحص `Origin`، و`dev-login`، و`rbac.rs`، وأمر `create-admin`، ومهمة التنظيف. المرجع: القسم 7 البنود 10 و11، والقسم 8، والقسم 10 المرحلة 2 في `PROJECT_PLAN.md`.

## الملفات المسموح تعديلها
* `crates/bi-server/**`
* `.env.example` (سطور جديدة فقط، بلا أسرار). إن منعك hook من تعديله، اكتب السطور في التقرير.
* `Cargo.toml` في الجذر: سطور جديدة فقط. المكتبات المتوقعة: `openidconnect`، و`reqwest` (rustls فقط)، و`axum-extra` (ميزة `cookie` فقط)، و`getrandom`، و`clap`.

لا تلمس `bi-store` ولا `bi-engine` ولا `frontend`. إن نقصت دالة في `bi-store`، اكتبها في التقرير ولا تضفها.

## قواعد خاصة بالمسار
* `AppError` في `error.rs` هو المكان الوحيد الذي يبني استجابة خطأ: `{ "code": "..." }` مع رمز HTTP. يحوّل `StoreError` عبر `code()`. لا نص داخلي في الجسم.
* `401` برمز `unauthenticated`، و`403` برمز `forbidden`.
* لا يُسجَّل token ولا كوكي ولا client secret ولا رابط فيه `code`.
* `rbac.rs` دوال صافية فوق `UserPermissions` من `bi-store`: هل يرى المستخدم المجلد، وهل يفتح المستعرض، و`admin` يرى كل شيء. قاعدة القسم 6 حرفياً، ولا تتكرر في مكان آخر.
* لا مسارات `/admin/*` ولا `/workspace/tree` هنا.
* الاختبارات بلا شبكة: منطق التحقق في `/callback` يُختبر كدوال تأخذ قيماً جاهزة (claims وstate وnonce)، لا بمزود حقيقي. الجلسات تُنشأ في الاختبار مباشرة عبر `bi-store`.

## الشرائح (commit لكل شريحة على الأقل)

### 1. الإعدادات والخطأ والحالة
`config.rs`: مسار قاعدة SQLite، والرابط العام (`PUBLIC_URL`)، وإعدادات OIDC (issuer وclient id وsecret)، و`ALLOWED_EMAIL_DOMAINS` الاختياري. `error.rs`: `AppError`. حالة التطبيق تحمل الـpool، و`main.rs` يفتح القاعدة عند الإقلاع.

### 2. الجلسة وفحص Origin
مستخرج (extractor) للمستخدم الحالي من كوكي `HttpOnly` و`Secure` و`SameSite=Lax`. معرّف الجلسة 32 بايتاً من `getrandom`. middleware يرفض كل طلب غير `GET` و`HEAD` إن كان `Origin` غير `PUBLIC_URL`. المساران `GET /auth/me` و`POST /auth/logout`.
**اختبارات:** بلا كوكي `401`، وجلسة منتهية `401`، و`POST` بـ`Origin` خاطئ أو بلا `Origin` يُرفض، و`/auth/me` يطابق الشكل في القسم 8.

### 3. `rbac.rs`
**اختبارات:** `all_folders = 1` يرى كل مجلدات المشروع، وصلاحية مجلد بلا صف مشروع لا تكفي، ومشروع آخر لا يُرى، و`can_browse_tables = 0` يمنع المستعرض، و`viewer` ليس `admin`.

### 4. OIDC
`GET /auth/oidc/start` و`GET /auth/oidc/callback`: PKCE وstate وnonce في كوكي مؤقتة `HttpOnly` عمرها 10 دقائق تُحذف في `/callback` نجح أم فشل. قواعد ربط الحساب الثلاث في القسم 7 البند 10.
**اختبارات:** state خاطئ يُرفض، وnonce خاطئ يُرفض، و`email_verified = false` يُرفض، وبريد غير مضاف أو معطّل يُرفض، ونطاق خارج `ALLOWED_EMAIL_DOMAINS` يُرفض، وبريد مربوط بـ`sub` آخر يُرفض بـ`account_linked_elsewhere`، والدخول الثاني يجد المستخدم بـ`(issuer, sub)` حتى لو تغيّر بريده عند المزود.

### 5. `dev-login` و`create-admin` والتنظيف
* ميزة Cargo `dev-login` تضيف `/auth/dev-login`، مع `compile_error!` عند `not(debug_assertions)`.
* `mijhar create-admin --email` عبر `clap`.
* مهمة تنظيف عند الإقلاع ثم كل ساعة (`tokio::spawn` على الـruntime الموجود، بلا خيط جديد).

## شرط القبول
* `just check` يمر في الـworktree (شغّل `cd frontend && npm ci` مرة واحدة قبله).
* `cargo build --release -p bi-server --features dev-login` يفشل، واذكر الناتج في التقرير.
* `just mem 5` يمر، واذكر رقم RSS قبل المسار وبعده.
* لا ملف فوق ~350 سطراً من كود غير الاختبارات، ولا دالة فوق ~60 سطراً.
* تقرير الإغلاق حسب AGENTS.md، القسم و-11.
