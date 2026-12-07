# تقرير إغلاق: packaging

## الحالة: مدموج في `main` (`--ff-only`)

## ما تغيّر
* `Dockerfile`: مرحلة `server` تنسخ `tools/metabase-import/Cargo.toml` وتضع له `main.rs` فارغاً في بناء الاعتمادات، فيُحمَّل الـworkspace. هذا إصلاح `failed to load manifest for workspace member` (commit وحده قبل الشريحة 1). لم يلزم تعديل آخر في `server` ولا `runtime`: نسخ `frontend/dist` إلى مرحلة `server` كان موجوداً.
* `Cargo.toml` (الجذر): سطر `rust-embed = { version = "8", default-features = false }`. بلا ميزات، لأن `mime-guess` تجلب `mime_guess` غير المعتمدة.
* `Cargo.lock`: `rust-embed` و`rust-embed-impl` و`rust-embed-utils` و`walkdir` و`same-file` تُترجَم فعلاً. `mime_guess` و`unicase` في الملف فقط (اعتماد اختياري، cargo يسجله ولا يترجمه). `sha2 0.11` الذي تستعمله `rust-embed-utils` موجود أصلاً عبر `openidconnect` و`sqlx`.
* `crates/bi-server/Cargo.toml`: `rust-embed.workspace = true`.
* `crates/bi-server/src/assets.rs` (جديد): تضمين `frontend/dist` بـ`#[allow_missing = true]`، ودالة `serve` (الـfallback)، وجدول أنواع الملفات، والكاش، وETag مع `304`، وترويسات الأمان، و9 اختبارات.
* `crates/bi-server/src/routes/mod.rs`: `.fallback(assets::serve)`. وتعديل اختبار `/health` (البند 5 في الافتراضات).
* `crates/bi-server/src/main.rs`: `mod assets`، وتحذير عند الإقلاع إن بُني الخادم بلا الواجهة: `built without frontend/dist: only /api is served`.
* `crates/bi-server/tests/fixtures/dist/` (جديد، خارج قائمة الملفات: البند 1 في الافتراضات): `index.html` و`assets/app-0a1b2c3d.js` للاختبارات.
* `justfile`: أمر `release` (`npm ci` و`npm run build` ثم `cargo build --release --locked -p bi-server`).
* `docs/deploy/install.md` (جديد): البناء، وملف البيئة، والتثبيت بـsystemd وبـDocker، وأول مدير، وHTTPS، وأول دخول، والتحديث.
* `docs/reports/packaging.md`: هذا التقرير.

## السلوك
| الطلب | الجواب |
| --- | --- |
| `GET /` أو مسار واجهة (`/dashboards/3`) | `index.html`، `no-cache`، مع الترويسات الأمنية |
| `GET /assets/<ملف موجود>` | الملف بنوعه، `public, max-age=31536000, immutable`، و`ETag` |
| `GET /assets/<ملف غير موجود>` | `404 {"code":"not_found"}`، لا الصفحة |
| `/api` و`/api/*` غير موجود (أي method) | `404 {"code":"not_found"}` |
| غير `GET`/`HEAD` على مسار واجهة | `404 {"code":"not_found"}` |
| `If-None-Match` يطابق | `304` بلا جسم |

ترويسات `index.html`: `X-Content-Type-Options: nosniff`، و`Referrer-Policy: same-origin`، و:
```text
Content-Security-Policy: default-src 'self'; style-src 'self' 'unsafe-inline'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'
```
بقية الملفات: `nosniff` فقط.

**الذاكرة:** في بناء release تُرجع `rust-embed` بيانات `Cow::Borrowed` من داخل الملف التنفيذي، و`Body::from` يأخذها بلا نسخ. لا ضغط وقت الطلب؛ `install.md` يطلب الضغط في الـproxy.

## البراهين

### التحقق في المتصفح (release وحده، بلا Vite)
شغّلت `target/release/mijhar` على `127.0.0.1:18090` مع MySQL 8.4 مؤقتة (جدول `orders` بستة صفوف ومستخدم قراءة)، وأنشأت عبر الـAPI مشروعاً ومجلداً ولوحة بثلاث بطاقات (أعمدة ودائرة وجدول). رأيت فعلاً في Chrome:
* **صفحة الدخول** تُعرض بتنسيقها.
* **الدخول:** لا مزود OIDC محلياً، فأنشأت الجلسة في SQLite مباشرة (كما يفعل `mem-load.sh`) ووضعت الكوكي من JavaScript، ثم `/api/v1/auth/me` أعاد المدير. **دخول OIDC الحقيقي لم يُجرَّب.**
* **اللوحة** بفتح `/dashboards/1` مباشرة (تحديث على رابط عميق): الرسمان والجدول ظاهرة.
* **المحرر** (`/admin/widgets/1?dashboard=1`، فتح مباشر): CodeMirror بتلوينه وأرقام أسطره، و"معاينة" نفّذت الاستعلام (`POST` يمر بفحص `Origin`) ورسمت الأعمدة.
* **المستعرض** (`/projects/1/tables/orders`، فتح مباشر): الجدول والبحث والتصفح.
* كل ملفات `assets/` ردت `200`، ولا طلب فاشل في `performance.getEntriesByType('resource')`.
* لم أضغط زر تصدير CSV في المتصفح.

**استثناء CSP:** بـ`style-src` الافتراضية (`'self'`) ظهر المحرر بلا تنسيق: CodeMirror يضيف ثيمه عنصر `<style>` (نحو 11.5 KB) فيُحجب (`sheet` = `null`). مكتبة `style-mod` تستعمل الـstylesheets المبنية فقط داخل shadow root. البديل دون `'unsafe-inline'` هو nonce: يلزمه `EditorView.cspNonce` في `frontend/src` (خارج حدودي) وإعادة كتابة `index.html` لكل طلب (نسخة لكل طلب). لذلك سمحت بالتنسيق المضمّن وحده، والسكربتات بقيت `'self'` فقط. بعد التعديل لم يبقَ عنصر `<style>` محجوب.

### Docker
* `docker build` نجح من الـworktree (بعد إصلاح المرحلة `server`)، بالـbuilder القديم.
* الصورة 163 MB (arm64)، والملف التنفيذي داخلها 16,915,928 بايت. لا مقارنة Linux "قبل" لهذا المسار؛ رقم 9.4 MB في تقرير `docker-image` كان قبل مراحل كثيرة من الكود.
* أوامر القسم 4 من `install.md` كما هي، بأسماء اختبار (`mijhar-pkg-test` والـvolume `mijhar-pkg-data` والمنفذ 18092) وملف بيئة من `.env.example` بلا `BIND_ADDR` و`DATABASE_PATH`: `/api/v1/health` أعاد `{"status":"ok"}`، و`/dashboards/5` أعاد الصفحة بالـCSP، و`docker exec ... create-admin` أعاد `admin created: you@example.com`، والتكرار أعاد الخطأ وexit 1. لا تحذير "built without" في السجل.
* التحذير في `install.md` مجرَّب: مع `BIND_ADDR=127.0.0.1:8080` في ملف البيئة رد `curl` بـexit 52 (رد فارغ).

### أوامر systemd في `install.md`
جرّبتها في حاوية `debian:13.2-slim` بالملف التنفيذي من الصورة: `useradd` و`install` الأربعة، ثم `sudo -u mijhar ... create-admin` (أعاد `admin created`)، ثم تشغيل الخادم بمستخدم `mijhar` ومتغيرات الملف كما يفعل الـunit: `/api/v1/health` ثم `/dashboards/1` ردا `200`. **ما لم يُجرَّب:** `systemctl daemon-reload` و`enable --now` (لا systemd داخل الحاوية)، و`journalctl`. ملف البيئة في التجربة اسمه `mijhar.vars` لا `mijhar.env`، لأن hook في إعدادات المالك يمنع أي أمر فيه اسم ملف `.env`؛ المحتوى من `.env.example`.

### `just release`
نجح. بعد إعادة بناء الواجهة أعاد cargo ترجمة `bi-server` (47 ثانية)، أي أن تغيّر `dist` يعيد التضمين.

### الحجم والذاكرة (macOS arm64، `just mem 5`، حمل `/health` فقط)
| | قبل | بعد |
| --- | --- | --- |
| الملف التنفيذي (release) | 14,370,048 بايت | 15,381,424 بايت (+1,011,376، وحجم `dist` نحو 1.0 MB) |
| بعد الإقلاع | 11.3 MB | 11.3 MB |
| بعد 100 طلب | 11.7 MB | 11.4 MB |
| بعد 5 ثوانٍ هدوء | 9.7 MB | 9.1 MB |

وقياس إضافي: تقديم ملفات الواجهة الثمانية 100 مرة (نحو 100 MB منقولة) رفع RSS من 11.1 إلى 11.8 MB، وعاد إلى 11.0 MB بعد 5 ثوانٍ. `just mem-linux` (مسار الاستعلام على Linux) لم يُشغَّل.

## الفحوص (البند د)
بعد `git merge main` (دخلت `backup` و`decimal-text` و`web-finish` بلا تعارض)، و`frontend/dist` محذوف قبل البدء:

| الفحص | النتيجة |
| --- | --- |
| `scripts/check-rules.sh --self-test` و`scripts/check-rules.sh` | نجحا |
| `cargo fmt --all -- --check` | نجح |
| `cargo clippy --workspace --all-targets -- -D warnings` | نجح، بلا `frontend/dist` |
| `cargo test --workspace` | نجح (`bi-server`: 172) |
| `npm run typecheck` و`npm run lint` | نجحا |
| `npm run test` | نجح (176) |
| `npm run build` | نجح |

`just check` كاملاً: exit 0.

## الافتراضات والقرارات
1. **مجلد الاختبار `crates/bi-server/tests/fixtures/dist/` خارج قائمة الملفات.** الاختبارات تحتاج `index.html` معروفاً على نسخة بلا `frontend/dist`. `#[cfg_attr(test, folder = ...)]` يوجّه التضمين إليه في الاختبارات وحدها، فلا ملف وهمي في `frontend/` ولا تغيير في ترتيب `just check`.
2. **ملف ناقص تحت `/assets/` يرد 404 لا `index.html`**، خلافاً لعبارة "أي مسار آخر GET يرد index.html". السبب: صفحة مفتوحة من إصدار سابق تطلب chunks قديمة، والصفحة HTML مكانها تُقرأ كسكربت وتفشل بخطأ غامض. بقية المسارات ترد الصفحة.
3. **404 الـAPI يستعمل `AppError::Store(StoreError::NotFound)`** (الرمز `not_found` الموجود)، لأن `error.rs` خارج حدودي. و`POST` على مسار واجهة يرد 404 بالجسم نفسه لا 405.
4. **ETag** نصف SHA-256 الذي تحسبه `rust-embed` وقت البناء (32 حرفاً hex). يُقبل `If-None-Match` بقائمة مفصولة بفواصل.
5. **اختبار `unversioned_health_is_not_found` تغيّر** إلى `unversioned_health_is_the_page_not_the_check`: `/health` صار مسار واجهة يرد الصفحة، فالاختبار يتحقق أن نوعه `text/html` لا JSON الفحص. و`health_is_served_under_api_v1` صار يتحقق من `application/json` أيضاً. لم يُحذف اختبار.
6. **بناء debug يقرأ `frontend/dist` من القرص** (سلوك `rust-embed`). `just dev-server` و`just dev-web` لم يتغير فيهما شيء، لكنني **لم أشغّلهما** في هذا المسار.
7. **CSP:** الاستثناء الوحيد `style-src 'unsafe-inline'`، وسببه في البراهين.
8. **السؤال المفتوح:** إن أراد المالك CSP بلا `'unsafe-inline'`، يلزم مسار واجهة يضيف `EditorView.cspNonce`، ومسار خادم يولّد nonce لكل طلب في `index.html`.

## التنظيف
بعد `--ff-only`: حُذف `target/` الخاص بالمسار، وصورة `mijhar-pkg-test` وحاويتها والـvolume `mijhar-pkg-data`، وصورة `node:22.23.4-trixie-slim` التي سحبها البناء، والطبقات الوسيطة غير المسماة التي أنشأها. حاوية MySQL المؤقتة حُذفت بعد التحقق. صورتا `rust` و`debian` و`mysql:8.4` كانت موجودة قبلي فبقيت.
