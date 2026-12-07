# المسار: packaging

| | |
| --- | --- |
| المرحلة | 8 (الواجهة داخل الملف التنفيذي) |
| الفرع | `track/packaging` |
| الـworktree | `../mijhar-wt/packaging` |
| يعتمد على | المرحلة 6 كاملة و`docker-image` (مدموجة) |
| يعمل بالتوازي مع | `backup` (في `cli.rs` و`backup.rs`) و`mem-linux` (مرحلة `memcheck` في `Dockerfile` و`scripts/mem-*`) و`decimal-text` (في `bi-engine`) و`web-finish` (في `frontend/`) |

## الهدف
ملف تنفيذي واحد يقدّم الواجهة والـAPI معاً: `frontend/dist` مضمَّن بـ`rust-embed`، مع رجوع SPA إلى `index.html`. المرجع: القسم 3 (سطر `rust-embed`) والقسم 5 (`assets.rs`) والقسم 7 والقسم 10 المرحلة 8 في `PROJECT_PLAN.md`، و`docs/reports/docker-image.md`.

## الملفات المسموح تعديلها
* `crates/bi-server/src/assets.rs` (جديد)، و`crates/bi-server/build.rs` إن لزم
* `crates/bi-server/src/routes/mod.rs` و`crates/bi-server/src/main.rs`: ربط الأصول فقط
* `crates/bi-server/Cargo.toml`، و`Cargo.toml` في الجذر (سطر `rust-embed` فقط)
* `Dockerfile`: مرحلتا `server` و`runtime` فقط (لا مرحلة `memcheck`)
* `justfile`: أمر جديد واحد لبناء الإصدار الكامل
* `docs/deploy/**`: ملف جديد `install.md` فقط
* `.gitignore`: سطر إن لزم

لا تلمس `routes/` الأخرى ولا `auth/` ولا `query/` ولا `cli.rs` ولا `frontend/src` ولا `scripts/`.

## قواعد خاصة بالمسار
* **`just check` لا يعتمد على بناء الواجهة أولاً:** `cargo clippy` و`cargo test` يعملان على نسخة نظيفة بلا `frontend/dist`. إن احتاج `rust-embed` المجلد وقت الترجمة، فالحل داخل `build.rs` أو بميزة cargo، لا بملف وهمي متتبَّع في git ولا بتغيير ترتيب `just check`.
* **التطوير كما هو:** `just dev-server` و`just dev-web` يعملان كاليوم (Vite يقدّم الواجهة ويحوّل `/api`).
* **التقديم:** `/api/*` للمسارات وحدها، ومسار API غير موجود يرد `404` بجسم الخطأ المعتاد لا `index.html`. ملف موجود في `dist` يُقدَّم بنوعه الصحيح. أي مسار آخر `GET` يرد `index.html` (SPA).
* **الكاش:** ملفات `assets/` ذات الاسم المجزّأ (hash) بـ`Cache-Control: public, max-age=31536000, immutable`. `index.html` بـ`no-cache`. `ETag` إن وفّرته `rust-embed` بلا مكتبة إضافية.
* **ترويسات الأمان على `index.html`:** `X-Content-Type-Options: nosniff`، و`Referrer-Policy: same-origin`، و`Content-Security-Policy` تسمح بالمصدر نفسه فقط (جرّب أن الرسوم والمحرر يعملان معها؛ اذكر أي استثناء لزم ولماذا).
* **الذاكرة:** الملفات تُقدَّم من البيانات المضمّنة مباشرة بلا نسخ إلى `Vec` لكل طلب، ولا ضغط وقت الطلب. اذكر حجم الملف التنفيذي قبل وبعد.
* **إصلاح `docker build` أولاً:** مرحلة `server` لا تنسخ `tools/metabase-import/Cargo.toml` وهو عضو في الـworkspace، فيفشل بناء الصورة اليوم (`failed to load manifest for workspace member`). الإصلاح في فقرة "الافتراضات" البند 1 من `docs/reports/mem-linux.md`. commit وحده قبل الشريحة 1.
* لا مكتبة غير `rust-embed` (بأقل ميزات). تخمين نوع الملف من الامتداد بجدول صغير في `assets.rs` إن كانت ميزة `mime-guess` تجلب مكتبة غير معتمدة.

## الشرائح (commit لكل شريحة على الأقل، والاختبار الفاشل أولاً)

### 1. التضمين والتقديم
**اختبارات:** `/` يرد `index.html`، ومسار عميق (`/dashboards/3`) يرده أيضاً، و`/api/v1/nope` يرد `404` JSON، وملف أصل يرد بنوعه وترويسة الكاش، و`POST` على مسار واجهة لا يرد الصفحة.
### 2. الترويسات
### 3. Dockerfile وأمر البناء ووثيقة التثبيت
`docs/deploy/install.md` بالعربية: التثبيت من الملف التنفيذي ومن Docker، وملف البيئة، و`create-admin`، وأول دخول. كل أمر مجرَّب.

## شرط القبول
* `just check` يمر على نسخة نظيفة بلا `frontend/dist`، و`git status --short` فارغ قبل الدمج.
* **تحقق فعلي:** ابنِ الإصدار الكامل وشغّله وحده (بلا Vite) وافتحه في المتصفح: الدخول، ولوحة برسومها، والمحرر، والمستعرض، وتحديث الصفحة على رابط عميق. وابنِ صورة Docker وشغّلها مرة. اذكر ما رأيته فعلاً وما لم تستطع.
* `just mem 5` يمر، واذكر RSS وحجم الملف التنفيذي قبل وبعد.
* قاعدة القرص (AGENTS.md و-10): `export CARGO_TARGET_DIR="$PWD/target"`، وبعد الدمج احذف `target/` وصور Docker وحاوياتها التي أنشأتها.
* ادمج نفسك حسب AGENTS.md القسم و-2، وتقرير الإغلاق في `docs/reports/packaging.md`.
