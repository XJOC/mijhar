# المسار: db-select

| | |
| --- | --- |
| المرحلة | 3 (خلل كشفه تقرير `server-tail`) |
| الفرع | `track/db-select` |
| الـworktree | `../mijhar-wt/db-select` |
| يعتمد على | `server-tail` (مدموج) |
| يعمل بالتوازي مع | `mem-fix` (في `bi-server/src/query/` و`cleanup.rs` و`state.rs` و`bi-engine/src/limits.rs` و`scripts/mem-*`) و`store-layout` (في `bi-store` ومسارات اللوحات) و`web-design` (في `frontend/`) |

## الهدف
`db_name` في المشروع هو القاعدة المختارة للاتصال دائماً. اليوم الاتصال يأخذ القاعدة من الرابط، والفهرس والحارس يأخذانها من `db_name`: إن اختلفا عرض المستعرض جداول قاعدة ونفّذ الاستعلام على أخرى، وإن خلا الرابط من الاسم فشل الاستعلام بخطأ MySQL 1046. المرجع: الشريحة 3 و"أسئلة مفتوحة" البند 2 في `docs/reports/server-tail.md`، والقسم 7 في `PROJECT_PLAN.md`.

## قرار محسوم (من المدير)
عند فتح الـpool يُضبط `MySqlConnectOptions::database(db_name)`، فيغلب `db_name` أي اسم في الرابط، ويصير الاسم في الرابط اختيارياً. لا خطأ جديد ولا حقل جديد.

## الملفات المسموح تعديلها
* `crates/bi-engine/src/mysql/session.rs` و`crates/bi-engine/src/source.rs` و`crates/bi-engine/src/executor.rs`: تمرير `db_name` إلى خيارات الاتصال فقط
* `crates/bi-engine/tests/**`: اختبار حي جديد
* `crates/bi-server/src/**`: فقط موضع الاستدعاء إن تغيّر توقيع دالة في المحرك، وبلا `query/` ولا `cleanup.rs` ولا `state.rs`. إن كان الموضع داخل هذه الثلاثة، فتوقف واكتب ذلك في التقرير
* `docs/deploy/install.md`: فقرة "اسم القاعدة في آخر الرابط إلزامي" تُصحَّح

لا تلمس `bi-store` ولا `frontend/` ولا `scripts/`. لا مكتبة جديدة.

## الشرائح (commit لكل شريحة على الأقل، والاختبار الفاشل أولاً)

### 1. القاعدة المختارة من `db_name`
**اختبارات حية (`live-db`):** رابط بلا اسم قاعدة ينفّذ `SELECT` بلا اسم قاعدة بنجاح؛ ورابط يسمّي قاعدة أخرى ينفّذ على قاعدة `db_name` لا قاعدة الرابط؛ والفهرس والاستعلام يريان الجدول نفسه.

### 2. الوثيقة
`install.md`: الاسم في الرابط اختياري، و`db_name` في المشروع هو الذي يُستعمل.

## شرط القبول
* `just check` يمر، و`git status --short` فارغ قبل الدمج.
* `just test-db` يمر على MySQL وMariaDB (`COMPOSE_PROJECT_NAME=mijhar-test-dbselect MYSQL_PORT=33151 MARIADB_PORT=33152`).
* `just mem 5` يمر، واذكر RSS قبل وبعد.
* قاعدة القرص (AGENTS.md و-10): `export CARGO_TARGET_DIR="$PWD/target"`، وبعد الدمج احذف `target/` وحاويات Docker التي أنشأتها.
* ادمج نفسك حسب AGENTS.md القسم و-2، وتقرير الإغلاق في `docs/reports/db-select.md`.
