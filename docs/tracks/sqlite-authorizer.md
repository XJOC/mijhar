# المسار: sqlite-authorizer

| | |
| --- | --- |
| المرحلة | 2.34: قواعد SQLite، حاجز ثانٍ داخل SQLite نفسه |
| الفرع | `track/sqlite-authorizer` |
| الـworktree | `../mijhar-wt/sqlite-authorizer` |
| يعتمد على | `main` (بعد دمج `sqlite-engine` و`sqlite-server`) |
| البناء | `export CARGO_TARGET_DIR="$PWD/target"` |
| المنافذ | الخادم 8301، وMySQL المؤقتة 33641 إن لزمت |

## اقرأ أولاً
`AGENTS.md`، و`docs/reports/sqlite-engine.md` و`docs/reports/sqlite-server.md` (بند "ما بقي مفتوحاً": `libsqlite3-sys`)، و`PROJECT_PLAN.md` القسم 0 (2.34) والقسم 7 (البند 6 في الحارس).

## الهدف
بعد الحارس يرفض SQLite نفسه كل ما ليس قراءة، فلا يكون الحارس الحاجز الوحيد أمام `ATTACH` و`VACUUM INTO` والدوال الممنوعة. قرار المالك (2026-12-10): `libsqlite3-sys` تبعيةً مباشرة بالإصدار نفسه وميزة `bundled` نفسها اللذين يجلبهما `sqlx`، فلا نسخة ثانية من SQLite ولا زيادة في الحجم إلا الكود.

## الشرائح (اختبار فاشل أولاً، وcommit لكل خطوة تعمل)
1. **التبعية:** سطر في `[workspace.dependencies]` وسطر في القسم 3 من الخطة بسببه وسطر في `scripts/approved-deps.txt` (يفحصه `check-rules`).
2. **الاختبارات أولاً** على ملفات SQLite حقيقية، والحارس خارج الطريق (كل جملة تذهب إلى اتصال من pool المحرك مباشرة): `ATTACH` و`DETACH` و`VACUUM` و`VACUUM INTO` مرفوضة من SQLite (رمز 23) ولا يُنشأ ملف ولا يُقرأ الآخر؛ `load_extension` مرفوض؛ كل كتابة وDDL ومعاملة؛ كل `PRAGMA` إلا ما يقرؤه الكتالوج؛ `SELECT` وCTE والنوافذ ودوال JSON وFTS تعمل كما كانت.
3. **الـauthorizer** (`sqlite/authorizer.rs`): `sqlite3_set_authorizer` على كل اتصال بعد `PRAGMA` الإعداد، تسمح بالقراءة وحدها. كل `unsafe` في هذا الملف وحده، ولكل كتلة تعليق SAFETY.
4. **الحدود** (`sqlite3_limit`) لكل اتصال، لكل منها سببه في تعليق.
5. **الوثائق:** القسم 3 والقسم 7 في الخطة، والقسم 11 في `docs/deploy/install.md`.

## الملفات المسموح تعديلها
`Cargo.toml` (سطر واحد جديد) وملف `crates/bi-engine/Cargo.toml` و`Cargo.lock` و`scripts/approved-deps.txt`؛ `crates/bi-engine/src/sqlite/**` (ملف جديد `authorizer.rs` ومجلد `authorizer/` لاختباراته، و`session.rs` لتركيبه، وتعليقات `dialect.rs`)؛ `crates/bi-engine/tests/sqlite_defence.rs` (نصه كان يقول إن الحارس الحاجز الوحيد)؛ `PROJECT_PLAN.md` (القسم 3 و0 و7)؛ `docs/deploy/install.md` (القسم 11 وحده)؛ `docs/reports/sqlite-authorizer.md` وسطر في `docs/progress.md`.

**الممنوع:** لا تغيير في الحارس نفسه (`guard.rs`)، ولا في قاعدة التطبيق (`bi-store`: الـauthorizer على اتصالات مشاريع SQLite وحدها)، ولا مكتبة أخرى.

## القبول
* `just check` كاملاً.
* `just mem` على MySQL مؤقتة، ومرة بـ`MEM_KIND=sqlite`.
* حجم `target/release/mijhar` قبل وبعد.

## الإغلاق
`git merge main`، ثم `just check`، ثم `--ff-only` (لا push)، ثم احذف `target/` وحاوياتك وأوقف خوادمك. التقرير بالعربية في `docs/reports/sqlite-authorizer.md`.
