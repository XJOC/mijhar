# تقرير إغلاق: docker-image

## الحالة: لم يُدمج بعد
`main` معطوب منذ دمج `web-errors`: الملفان `frontend/src/api/queryClient.ts` و`frontend/src/features/auth/LogoutButton.tsx` يستوردان `frontend/src/api/session.ts`، والملف لم يُضَف إلى git. هو موجود untracked في `../mijhar-wt/web-errors` فقط. لذلك يفشل `npm run typecheck` و`npm run build` على `main` وعلى كل فرع دمجه، ومعهما `just check`.
الملف خارج حدود هذا المسار، فلم أعدّله، ولم أدمج (لا دمج و`just check` فاشل).
**المطلوب لإكمال الدمج:** commit للملف `session.ts` في `main` (من مسار `web-errors` أو مسار إصلاح)، ثم في هذا الـworktree: `git merge main`، ثم `just check`، ثم `merge --ff-only`.

## ما تغيّر
* `Dockerfile` (جديد): أربع مراحل. `web` (Node 22.23.4) تبني الواجهة، و`server` (Rust 1.100.1) تبني `mijhar`، و`base` (Debian 13.2 slim، glibc) فيها المستخدم والملف التنفيذي والمتغيرات، و`runtime` (الافتراضية) تضيف `VOLUME` و`EXPOSE` و`ENTRYPOINT`. ومرحلة `memcheck` مبنية على `base` مع `curl` و`procps` لقياس الذاكرة فقط.
* `.dockerignore` (جديد): يستثني `target/` و`node_modules/` و`frontend/dist` و`.git` و`.env` و`.env.*` وملفات SQLite و`docs`.
* `scripts/mem-linux.sh` (جديد): يبني مرحلة `memcheck` ويشغّل داخلها `scripts/mem-check.sh` نفسه. يمرّر `BUDGET_MB` و`REQUESTS` و`QUIET_SECONDS` إن ضُبطت.
* `justfile`: أمر جديد `mem-linux quiet="60"` على نمط `mem`. لم يُعدَّل أمر موجود.
* `deploy/mijhar.service` (جديد): مستخدم `mijhar`، و`EnvironmentFile=/etc/mijhar/mijhar.env` للأسرار، و`MALLOC_ARENA_MAX=2`، و`StateDirectory=mijhar` لقاعدة SQLite، و`Restart=on-failure`، و`NoNewPrivileges` و`ProtectSystem=strict` و`ProtectHome` و`PrivateTmp` و`PrivateDevices`.
* `docs/reports/docker-image.md`: هذا التقرير.

## البراهين

### الشريحة 1: الصورة
البناء من نسخة مؤقتة خارج المستودع فيها كل الملفات المتتبعة في git، مضافاً إليها `session.ts` من `web-errors`. بدونه تفشل مرحلة `web`. النتائج:
* `docker build` نجح، في 3:56 دقيقة أول مرة بلا كاش.
* `curl /api/v1/health` أعاد `{"status":"ok"}`.
* `id` داخل الحاوية: `uid=10001(mijhar) gid=10001(mijhar)`. ملفات `mijhar.db` و`-wal` و`-shm` يملكها 10001 داخل الـvolume.
* `docker stop` أنهى الخادم في 0.1 ثانية، وفي السجل `shutting down`، أي أن SIGTERM يصل.
* **حجم الصورة: 153 MB** (arm64)، منها 142 MB صورة `debian:13.2-slim` نفسها، والملف التنفيذي 9.4 MB.

### الشريحة 2: `just mem-linux`
الحمل هو حمل `mem-check.sh` نفسه: 100 طلب متزامن على `/api/v1/health`، ثم هدوء 60 ثانية. RSS مقروء من `/proc` داخل الحاوية.

| القياس | بعد الإقلاع | بعد 100 طلب | بعد 60 ثانية هدوء | RssAnon / RssFile |
| --- | --- | --- | --- | --- |
| Linux، `MALLOC_ARENA_MAX=2` (`scripts/mem-linux.sh`) | 7.1 MB | 7.3 MB | **7.3 MB** | 1256 kB / 6204 kB |
| Linux، بدون `MALLOC_ARENA_MAX` | 7.3 MB | 7.5 MB | 7.5 MB | 1448 kB / 6200 kB |
| macOS (`just mem`) | 10.1 MB | 10.2 MB | 8.1 MB | — |

* أمر القياس بدون المتغير: `docker run --rm --entrypoint env mijhar-memcheck -u MALLOC_ARENA_MAX /usr/local/bin/mem-check.sh`. تحققت أن المتغير غائب فعلاً داخل الحاوية بهذا الأمر.
* مسار الفشل: `BUDGET_MB=5` أعطى `FAIL: resident memory is above the budget` وexit 1.
* شُغّل `scripts/mem-linux.sh` من النسخة المؤقتة نفسها، للسبب المذكور في الحالة. `just mem-linux` من هذا الـworktree سيفشل في مرحلة `web` حتى يُصلَح `main`.

### الشريحة 3: `deploy/mijhar.service`
`systemd-analyze verify` في حاوية `debian:13.2-slim` مع حزمة `systemd`، والملف التنفيذي منسوخ من الصورة: لا تحذير ولا خطأ.
**تنبيه:** `verify` يعيد exit 0 حتى مع مفتاح خاطئ. جرّبت `Restart=sometimes` و`NoNewPrivilegez=true`، فطبع تحذيرين وأكمل بـexit 0. لذلك الحكم بقراءة الإخراج، لا برمز الخروج. ملف البيئة نفسه لم يُنشأ في الاختبار، لأن `verify` لا يفتحه.

## الفحوص (البند د)
| الفحص | النتيجة |
| --- | --- |
| `scripts/check-rules.sh --self-test` و`scripts/check-rules.sh` | نجحا |
| `cargo fmt --all -- --check` | نجح |
| `cargo clippy --workspace --all-targets -- -D warnings` | نجح |
| `cargo test --workspace` | نجح |
| `npm run lint` | نجح |
| `npm run typecheck` | **فشل**: `TS2307: Cannot find module './session'` في الملفين أعلاه، بسبب `main` |
| `npm run build` | **فشل** للسبب نفسه |

هذا المسار لا يمس الكود. الفشلان موجودان على `main` كما هو (`1e6d4bb`).

## الافتراضات والقرارات
1. **لا BuildKit على هذا الجهاز:** `docker buildx` غير مثبت، فيعمل الـbuilder القديم. هو يبني كل المراحل مع `docker build` العادي، ومنها `memcheck`، فيزيد البناء طبقة `apt` مخزنة في الكاش. الـDockerfile يعمل مع BuildKit أيضاً، وهناك تُبنى مرحلة `memcheck` فقط حين تُطلب بـ`--target`.
2. **كاش الاعتمادات:** ملفات `Cargo.toml` و`Cargo.lock` تُنسخ أولاً، وتُبنى الاعتمادات على crates فارغة. بعد نسخ الكود يُلمس كل ملف `.rs`، لأن COPY يحفظ تاريخ الملف على الجهاز، وقد يكون أقدم من بناء الـstub فلا يعيد cargo البناء.
3. **الواجهة المبنية تُنسخ إلى `frontend/dist` في مرحلة Rust** حيث سيقرؤها `rust-embed`. الخادم لا يقدّمها بعد، فالمسار `packaging` يربطها.
4. **المستخدم والمجموعة رقمهما 10001** صراحة (`USER 10001:10001`)، حتى يعمل `runAsNonRoot` في أي منصة. أول بناء أنشأ المجموعة برقم نظام مختلف فظهرت الملفات بمجموعة بلا اسم، فأُضيف `groupadd --gid 10001`.
5. **لا `ca-certificates` في الصورة:** `reqwest` يستعمل `webpki-roots` المضمنة في الملف التنفيذي (`Cargo.lock`).
6. **لا `HEALTHCHECK`:** صورة التشغيل بلا `curl`، والملف التنفيذي بلا أمر فحص.
7. **في systemd** قيم `EnvironmentFile` تغلب `Environment=`. إن وضع الملف `DATABASE_PATH=mijhar.db` كما في `.env.example`، يُحلّ المسار داخل `WorkingDirectory=/var/lib/mijhar`، فالنتيجة واحدة.
8. **القياس على aarch64** (colima على Apple Silicon). لم يُقَس amd64.

## أسئلة مفتوحة
1. حمل `mem-check.sh` خفيف: طلبات `/health` فقط، فالفرق بين الحالتين صغير (0.2 MB). قياس المرحلة 3 في الخطة (طلبات متنوعة، وبعضها يُقطع عند `max_bytes`) غير موجود بعد في `mem-check.sh`. توسيعه عمل مسار `mem-linux`.
2. هل يُقاس amd64 أيضاً (عبر `docker build --platform linux/amd64`، أبطأ بكثير بالمحاكاة)، أم يكفي قياس aarch64؟
3. هل يريد `packaging` أمراً مثل `mijhar health` ليُضاف `HEALTHCHECK` بلا `curl`؟
