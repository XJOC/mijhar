# تقرير المسار release-ci

## ما تغيّر
* `.github/workflows/release.yml` (جديد): يعمل عند وسم `v*` فقط. أربع مهام: `binary` (amd64 على `ubuntu-24.04` وarm64 على `ubuntu-24.04-arm`، بناء الواجهة ثم `cargo build --release --locked -p bi-server`، ويحزم `mijhar` و`mijhar.service` و`LICENSE` في `mijhar-<version>-linux-<arch>.tar.gz`)، و`image` (صورة لكل معمارية على مشغّلها الأصلي إلى ghcr.io بوسم `<version>-<arch>`)، و`manifest` (يدمجهما في `<version>` و`latest`)، و`release` (ينشئ إصدار GitHub بالملفين و`SHA256SUMS`). الصلاحيات الافتراضية `contents: read`، ويُرفع كل job عند الحاجة فقط. الأسرار: `GITHUB_TOKEN` وحده. Cache لـcargo وnpm وطبقات Docker.
* `docs/deploy/install.md`: أُعيدت كتابتها بالإنجليزية: أمر `docker run` من ghcr.io أولاً، ثم ملف البيئة، ثم الملف التنفيذي مع systemd (من أرشيف الإصدار)، ثم البناء من المصدر، ثم أول مدير. كُتب صراحة أن المدير الأول بأمر `create-admin` والدخول بـOIDC، وأن صفحة الإعداد والدخول بكلمة مرور قادمان.
* `README.md` و`README.ar.md`: قسم البدء السريع يعرض الأمر الواحد ويشير إلى الوثيقة.
* `Dockerfile` و`.dockerignore`: لم يتغيرا.

## الفحوص
* `actionlint` (صورة rhysd/actionlint): نجح بلا أي ملاحظة.
* `docker build --target runtime` محلياً (arm64 على هذا الجهاز): نجح. حجم الصورة 165 MB على القرص (37.4 MB محتوى مضغوط). التشغيل على المنفذ 8150: `GET /api/v1/health` رد 200 بـ`{"status":"ok"}`. حُذفت الصورة والحاوية. (المسار `/api/v1/health` لا `/health`.)
* `just check`: انظر السطر الأخير أدناه.
* لم يُشغَّل (يحتاج وسماً حقيقياً): الدفع إلى ghcr.io، وإرفاق الملفات بالإصدار، وبناء amd64 على المشغّل الأصلي، وتشغيل مهام GitHub نفسها.

## افتراضات وأسئلة مفتوحة
* اسم الصورة `ghcr.io/xjoc/mijhar` مفترض من اسم المستودع `XJOC/mijhar`؛ بعد أول دفع يجب جعل الحزمة عامة من إعدادات GitHub حتى يسحبها الجميع.
* إصدار Rust في الـworkflow مثبت على 1.100.1 مثل Dockerfile.
* `--generate-notes` يولّد ملاحظات الإصدار تلقائياً.
* الأمثلة في الوثيقة تذكر `v2.0.0` كمثال فقط.
* `just check` كاملاً (fmt وclippy واختبارات Rust وtypecheck وlint وbuild وcheck-rules): نجح بعد دمج `main` (كان محدّثاً أصلاً).
