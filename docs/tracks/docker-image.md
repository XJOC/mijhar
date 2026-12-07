# المسار: docker-image

| | |
| --- | --- |
| المرحلة | 8 (جزء مبكر: الصورة وقياس Linux) |
| الفرع | `track/docker-image` |
| الـworktree | `../mijhar-wt/docker-image` |
| يعتمد على | لا شيء |
| يفتح الطريق لـ | `mem-linux` و`packaging` |

## الهدف
صورة Docker متعددة المراحل تبني `mijhar` وتشغّله على Linux، وأمر يقيس الذاكرة داخلها، لأن حد 50 MB يُقاس رسمياً على Linux وكل أرقامنا حتى الآن من macOS. المرجع: القسم 7 البند 12، والقسم 10 المرحلة 8 في `PROJECT_PLAN.md`.

## الملفات المسموح تعديلها
* `Dockerfile` و`.dockerignore` (جديدان، في الجذر)
* `deploy/mijhar.service` (جديد: مثال systemd)
* `scripts/mem-linux.sh` (جديد)
* `justfile`: إضافة أمر `mem-linux` فقط، بلا تعديل أمر موجود

**لا تعدّل أي كود** في `crates/` ولا `frontend/` ولا `scripts/mem-check.sh`. إن احتاج القياس تغييراً في أحدها، اكتبه في التقرير. دمج الواجهة داخل الملف التنفيذي (`rust-embed`) ووثائق النشر في مسار `packaging` لاحقاً.

## قواعد خاصة بالمسار
* مرحلة بناء للواجهة (Node)، ومرحلة بناء لـRust، ومرحلة تشغيل صغيرة على glibc (لا Alpine: حد الذاكرة والمخصص محسوبان على glibc).
* مرحلة التشغيل: مستخدم غير root، و`MALLOC_ARENA_MAX=2`، و`BIND_ADDR=0.0.0.0:8080` داخل الحاوية فقط، ومجلد بيانات لقاعدة SQLite كـvolume.
* لا سر ولا ملف `.env` داخل الصورة. `.dockerignore` يستثني `target/` و`node_modules/` و`.git` وملفات البيئة.
* إصدارات الصور الأساسية مثبتة برقم، لا `latest`.
* ترتيب الطبقات يحفظ كاش الاعتمادات: ملفات `Cargo.toml` و`Cargo.lock` و`package-lock.json` قبل الكود.
* ملف systemd: مستخدم خاص، و`MALLOC_ARENA_MAX=2`، و`EnvironmentFile` للأسرار، وخيارات العزل الأساسية (`NoNewPrivileges` و`ProtectSystem` و`PrivateTmp`)، وإعادة التشغيل عند الفشل.
* Docker على هذا الجهاز يعمل عبر colima.

## الشرائح (commit لكل شريحة على الأقل)

### 1. `Dockerfile` و`.dockerignore`
**برهان:** `docker build` ينجح، والحاوية ترد على `/api/v1/health`، وتعمل بمستخدم غير root. اذكر حجم الصورة النهائية.

### 2. `just mem-linux`
يبني الصورة ويشغّل داخلها حمل `scripts/mem-check.sh` نفسه (100 طلب ثم هدوء 60 ثانية)، ويقرأ RSS من `/proc` داخل الحاوية، ويفشل فوق 50 MB.
**برهان:** الرقم على Linux مقابل رقم `just mem` على macOS، مع `MALLOC_ARENA_MAX=2` وبدونه.

### 3. `deploy/mijhar.service`
**برهان:** `systemd-analyze verify` داخل حاوية إن أمكن؛ وإن لم يمكن، اذكر ذلك.

## شرط القبول
* `just check` يمر (شغّل `cd frontend && npm ci` مرة واحدة قبله).
* `just mem-linux` يمر، والأرقام في التقرير.
* ادمج نفسك حسب AGENTS.md القسم و-2، وتقرير الإغلاق في `docs/reports/docker-image.md`.
