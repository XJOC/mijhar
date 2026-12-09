# المسار: mem-argon2

| | |
| --- | --- |
| المرحلة | الإصدار الثاني: إعادة الذاكرة تحت حد 50 MB بعد الدخول بكلمة مرور (الخطة 2.21) |
| الفرع | `track/mem-argon2` |
| الـworktree | `../mijhar-wt/mem-argon2` |
| يعتمد على | `main` بعد دمج `server-password-fix` |
| يعمل بالتوازي مع | مسارات المحادثات الأخرى (`docs/parallel-streams.md`) |

## الهدف
`just mem-linux` (القياس الرسمي) فشل: 66.1 MB بعد الهدوء (anon 54.5)، وآخر قياس ناجح كان نحو 26 MB (anon نحو 16) في `docs/reports/release-check.md`. الخليط صار فيه طلبات دخول بكلمة مرور منذ `server-password`، وكل hash يحجز 9 MiB.

**الفرضية (لم تُثبت):** مع glibc، تحرير كتلة كبيرة جاءت بـ`mmap` يرفع عتبة `mmap` الديناميكية، فتأتي كتل الـhash التالية من الـheap أو من arena خيط `spawn_blocking`، وتبقى محجوزة بعد تحريرها.

**العقد:** القسم 7 (الذاكرة وحد 50 MB) والقسم 8 نقطة "argon2id" في فقرة الخطة 2.21. لا تغيّر معاملات argon2 (9 MiB، 4 دورات، خيط واحد) ولا الحد.

## الشرائح
1. **التشخيص أولاً، والأرقام في التقرير:** `just mem-linux` على `main` كما هو، ثم مرة بلا طلبات الدخول في الخليط (متغير بيئة مؤقت في السكربت أو نسخة محلية لا تُدمج)، لفصل أثر الـhash عن غيره (PostgreSQL دُمج أيضاً). إن لم يكن الـhash هو السبب، توقف واكتب ما وجدت.
2. **الإصلاح الأصغر الذي يمر:** جرّب بالترتيب وقِس كل واحد:
   * عتبة `mmap` ثابتة في الصورة ووحدة systemd (`MALLOC_MMAP_THRESHOLD_=131072` بجانب `MALLOC_ARENA_MAX=2`)، فكل كتلة كبيرة تُعاد إلى النظام عند تحريرها، أضف حالة لها في `scripts/mem-linux.sh`.
   * إن لم يكفِ: ذاكرة argon2 من مخزن واحد يُعاد استعماله (`hash_password_into_with_memory` أو ما يقابله في `argon2`)، محجوز مرة واحدة خلف الـSemaphore نفسه، 9 MiB مكتوبة كحد.
   اختر ما يمر بأقل تغيير، واكتب لماذا.
3. **الحالة الرسمية:** الحالة التي تمر تصير الافتراضية في `Dockerfile` و`deploy/mijhar.service`، و`docs/deploy/install.md` يذكر المتغير إن كان للتثبيت بالملف التنفيذي.

## الملفات المسموح تعديلها
* `Dockerfile`، و`deploy/mijhar.service`، و`scripts/mem-linux.sh` و`scripts/mem-check.sh` و`scripts/mem-load.sh`.
* `crates/bi-server/src/auth/password.rs` واختباراته، فقط إن احتاجه الخيار الثاني.
* `docs/deploy/install.md`: سطر المتغير.
* `docs/reports/mem-argon2.md`.

**الممنوع:** لا مكتبة جديدة. لا تُضعف الفحص ولا ترفع الحد.

## الفحوص
* `just check` كاملاً (`export CARGO_TARGET_DIR="$PWD/target"`).
* `just mem-linux` ثلاث مرات على الحالة النهائية، كلها تحت 50 MB بعد الهدوء، والجدول في التقرير.

## الإغلاق
كما في `AGENTS.md` البند و: دمج `main`، ثم `just check`، ثم `--ff-only`، ثم حذف `target/` وصور Docker وحاوياتك، والتقرير بالعربية في `docs/reports/mem-argon2.md` قبل الدمج.
