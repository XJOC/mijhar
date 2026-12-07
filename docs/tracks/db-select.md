# المسار: db-select

| | |
| --- | --- |
| المرحلة | 3 (خلل كشفه تقرير `server-tail`) |
| الفرع | `track/db-select` |
| الـworktree | `../mijhar-wt/db-select` |
| يعتمد على | `server-tail` (مدموج) |
| يعمل بالتوازي مع | `web-fixes` (في `frontend/`) |

## الهدف
`db_name` في المشروع هو القاعدة المختارة للاتصال دائماً. اليوم الاتصال يأخذ القاعدة من الرابط، والفهرس والحارس يأخذانها من `db_name`: إن اختلفا عرض المستعرض جداول قاعدة ونفّذ الاستعلام على أخرى، وإن خلا الرابط من الاسم فشل الاستعلام بخطأ MySQL 1046. المرجع: الشريحة 3 و"أسئلة مفتوحة" البند 2 في `docs/reports/server-tail.md`، والقسم 7 في `PROJECT_PLAN.md`.

## قرار محسوم (من المدير)
عند فتح الـpool يُضبط `MySqlConnectOptions::database(db_name)`، فيغلب `db_name` أي اسم في الرابط، ويصير الاسم في الرابط اختيارياً. لا خطأ جديد ولا حقل جديد.

## الملفات المسموح تعديلها
* `crates/bi-engine/src/mysql/session.rs` و`crates/bi-engine/src/source.rs` و`crates/bi-engine/src/executor.rs`: تمرير `db_name` إلى خيارات الاتصال فقط
* `crates/bi-engine/tests/**`: اختبار حي جديد
* `crates/bi-server/src/**`: فقط موضع الاستدعاء إن تغيّر توقيع دالة في المحرك، وبلا `query/` ولا `cleanup.rs` ولا `state.rs`. إن كان الموضع داخل هذه الثلاثة، فتوقف واكتب ذلك في التقرير
* `docs/deploy/install.md`: فقرة "اسم القاعدة في آخر الرابط إلزامي" تُصحَّح
* `scripts/mem-load.sh`: إضافة العمود `amount` إلى استعلامات الحمل فقط
* `crates/bi-store/tests/db.rs`: اختبار عدد الترحيلات فقط

لا تلمس `frontend/` ولا غير ما ذُكر في `bi-store` و`scripts/`. لا مكتبة جديدة.

## الشرائح (commit لكل شريحة على الأقل، والاختبار الفاشل أولاً)

### 1. القاعدة المختارة من `db_name`
**اختبارات حية (`live-db`):** رابط بلا اسم قاعدة ينفّذ `SELECT` بلا اسم قاعدة بنجاح؛ ورابط يسمّي قاعدة أخرى ينفّذ على قاعدة `db_name` لا قاعدة الرابط؛ والفهرس والاستعلام يريان الجدول نفسه.

### 2. الوثيقة
`install.md`: الاسم في الرابط اختياري، و`db_name` في المشروع هو الذي يُستعمل.

### 3. قياس الذاكرة يمر بعمود `DECIMAL`
استعلامات `near` و`cut` و`cached` في `scripts/mem-load.sh` تقرأ العمود `amount` الموجود في `scripts/mem-seed.sql` (المرجع: الشريحة 4 في `docs/reports/server-tail.md`). لا يُخفَّف الحمل ولا يُرفع الحد. اذكر `just mem-linux 60 "arena2 arena2 arena2"` قبل وبعد؛ إن تجاوزت قراءة 50 MB بعد الهدوء فاكتب الأرقام وتوقف قبل الدمج.

### 4. اختبار عدد الترحيلات لا يُعدَّل مع كل ترحيل
`crates/bi-store/tests/db.rs` يقارن عدد الترحيلات المطبقة قبل إعادة الفتح وبعدها بدل رقم ثابت (المرجع: البند 1 في آخر `docs/reports/store-layout.md`). ما يثبته الاختبار لا يضعف: إعادة الفتح لا تطبّق ترحيلاً مرتين.

## شرط القبول
* `just check` يمر، و`git status --short` فارغ قبل الدمج.
* `just test-db` يمر على MySQL وMariaDB (`COMPOSE_PROJECT_NAME=mijhar-test-dbselect MYSQL_PORT=33151 MARIADB_PORT=33152`).
* قاعدة القرص (AGENTS.md و-10): `export CARGO_TARGET_DIR="$PWD/target"`، وبعد الدمج احذف `target/` وصور Docker وحاوياتها التي أنشأتها (`IMAGE=mijhar-memcheck-dbselect MEM_PROJECT=mijhar-mem-dbselect` لقياس الذاكرة).
* ادمج نفسك حسب AGENTS.md القسم و-2، وتقرير الإغلاق في `docs/reports/db-select.md`.
