# المسار: csv-datetime

| | |
| --- | --- |
| المرحلة | 3 (سؤال كشفه `release-check`) |
| الفرع | `track/csv-datetime` |
| الـworktree | `../mijhar-wt/csv-datetime` |
| يعتمد على | `release-check` (مدموج) |
| يعمل بالتوازي مع | `web-last` (في `frontend/`) |

## الهدف
ملف CSV يكتب `DATETIME` و`TIMESTAMP` بحرف `T` (`2024-01-01T09:30:00`)، فلا يقرؤه Excel تاريخاً، ويختلف عمّا تعرضه الواجهة. المرجع: البند 4 من قائمة العيوب في `docs/reports/release-check.md`.

## قرار محسوم (من المدير)
* في CSV يُكتب التاريخ والوقت بصيغة MySQL: `2024-01-01 09:30:00`، والكسور كما هي اليوم (تظهر حين لا تكون صفراً).
* JSON لا يتغير: يبقى بحرف `T`، لأن الواجهة تقرؤه.
* لا يُحوَّل نص عادي يشبه التاريخ: التغيير لأعمدة التاريخ والوقت وحدها.

## الملفات المسموح تعديلها
* `crates/bi-engine/src/mysql/types.rs` و`crates/bi-engine/src/mysql/read.rs`
* `crates/bi-engine/src/csv.rs` و`crates/bi-engine/src/json.rs`: فقط ما يلزم ليفرّق الكاتبان
* `crates/bi-engine/src/executor.rs` و`crates/bi-engine/src/explorer.rs`: موضع الاستدعاء فقط إن تغيّر توقيع
* `crates/bi-engine/tests/**`

لا تلمس `frontend/` ولا `crates/bi-server/` ولا `crates/bi-store/`. إن لزم ملف خارج القائمة، فتوقف واكتب السبب في التقرير. لا مكتبة جديدة، ولا تخصيص ذاكرة جديد لكل خلية (AGENTS.md القسم هـ).

## الشرائح (commit لكل شريحة على الأقل، والاختبار الفاشل أولاً)

### 1. صيغة التاريخ والوقت في CSV
**اختبارات الوحدة:** الخلية نفسها تُكتب بمسافة في CSV وبحرف `T` في JSON، بكسور وبلا كسور؛ ونص `VARCHAR` فيه `T` لا يتغير.
**اختبار حي (`live-db`):** تصدير جدول فيه `DATETIME` و`TIMESTAMP` و`DATE` و`NULL` على MySQL وMariaDB.

## شرط القبول
* `just check` يمر، و`git status --short` فارغ قبل الدمج.
* `just test-db` يمر (`COMPOSE_PROJECT_NAME=mijhar-test-csvdt MYSQL_PORT=33241 MARIADB_PORT=33242`).
* المسار يمس مسار الاستعلام: `just mem-linux 60 "arena2 arena2 arena2"` بـ`IMAGE=mijhar-memcheck-csvdt MEM_PROJECT=mijhar-mem-csvdt`. الحد 50 MB بعد الهدوء؛ إن تجاوزته قراءة فاكتب الأرقام وتوقف قبل الدمج.
* قاعدة القرص (AGENTS.md و-10): `export CARGO_TARGET_DIR="$PWD/target"`. بعد الدمج احذف `target/` وصورة Docker وحاوياتها التي أنشأتها.
* ادمج نفسك حسب AGENTS.md القسم و-2، وتقرير الإغلاق في `docs/reports/csv-datetime.md`.
