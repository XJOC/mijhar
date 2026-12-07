# المسار: server-tail

| | |
| --- | --- |
| المرحلة | 8 (ما تركته تقارير `backup` و`web-finish` و`decimal-text`) |
| الفرع | `track/server-tail` |
| الـworktree | `../mijhar-wt/server-tail` |
| يعتمد على | `backup` و`packaging` (مدموجان) |
| يعمل بالتوازي مع | `mem-fix` (في `query/` و`cleanup.rs` و`state.rs` و`scripts/mem-*.sh`) و`web-tail` (في `frontend/`) |

## الهدف
أربع تتمات صغيرة في الخادم ووثائق النشر. المرجع: "ملاحظات للمدير" البند 4 و"أسئلة مفتوحة" في `docs/reports/backup.md`، والبند 3 من أسئلة `docs/reports/web-finish.md`، والبند 5 من أسئلة `docs/reports/decimal-text.md`.

## الملفات المسموح تعديلها
* `crates/bi-server/src/main.rs`: إغلاق الـpool بعد توقف الخادم فقط
* `crates/bi-server/tests/**`: اختبار واحد للإغلاق إن أمكن بلا شبكة
* `docs/deploy/install.md` و`docs/deploy/backup.md`
* `scripts/mem-seed.sql`: عمود `DECIMAL` واحد

لا تلمس `query/` ولا `cleanup.rs` ولا `state.rs` ولا `scripts/mem-*.sh` (مسار `mem-fix`) ولا `frontend/`. لا مكتبة جديدة.

## الشرائح (commit لكل شريحة على الأقل)

### 1. إغلاق قاعدة SQLite عند الإيقاف
بعد عودة `axum::serve` (SIGTERM أو Ctrl-C) يُغلق الـpool، فيُدمج ملف WAL في الملف الأساسي. مهمة التنظيف في الخلفية لا تمنع الإغلاق ولا تؤخره أكثر من ثوانٍ؛ اذكر كيف تأكدت.
**برهان:** خادم استقبل كتابات ثم أُوقف بـSIGTERM: حجم `mijhar.db-wal` قبل التعديل وبعده.

### 2. النسخ والاستعادة في Docker
قسم في `docs/deploy/backup.md`: `docker exec … mijhar backup` إلى مسار داخل الـvolume ثم `docker cp`، والاستعادة بإيقاف الحاوية. وسطر في `install.md` يشير إليه. كل أمر مجرَّب على صورة مبنية من الفرع.

### 3. اسم القاعدة في رابط الاتصال
تحقق في الكود أولاً: هل يلزم أن يحوي رابط اتصال المشروع اسم القاعدة (تقرير `web-finish` رأى خطأ MySQL 1046 بدونه رغم `db_name` في المشروع)؟ اكتب ما وجدته سطراً واضحاً في `install.md` عند شرح رابط الاتصال. لا تغيّر السلوك؛ إن رأيته خللاً فاكتبه في التقرير.

### 4. عمود `DECIMAL` في بذرة قياس الذاكرة
عمود `DECIMAL(12,2)` في جدول `scripts/mem-seed.sql` الذي يقرؤه الحمل، حتى يمر القياس بمسار `DECIMAL`. حجم البذرة وعدد الصفوف كما هما. اذكر `just mem 5` مع `MEM_DB_URL` قبل وبعد.

## شرط القبول
* `just check` يمر، و`git status --short` فارغ قبل الدمج.
* `just test-db` يمر (`COMPOSE_PROJECT_NAME=mijhar-test-tail MYSQL_PORT=33121 MARIADB_PORT=33122`).
* قاعدة القرص (AGENTS.md و-10): `export CARGO_TARGET_DIR="$PWD/target"`، وبعد الدمج احذف `target/` وصور Docker وحاوياتها التي أنشأتها. `--release` للشريحتين 2 و4 فقط.
* ادمج نفسك حسب AGENTS.md القسم و-2، وتقرير الإغلاق في `docs/reports/server-tail.md`.
