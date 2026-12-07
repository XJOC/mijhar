# المسار: engine-guard

| | |
| --- | --- |
| المرحلة | 3 (الحارس) |
| الفرع | `track/engine-guard` |
| الـworktree | `/Users/omar/Desktop/OmarProjects/mijhar-wt/engine-guard` |
| يعتمد على | `engine-template` (مدموج) |
| يعمل بالتوازي مع | `engine-output` في الـcrate نفسه |

## الهدف
حارس SQL فوق ناتج `template.rs`، بالاختبارات أولاً. المرجع: القسم 7 البند 6، والقسم 2 البند 2 في `PROJECT_PLAN.md`.

## الملفات المسموح تعديلها
* `crates/bi-engine/src/guard.rs` (جديد)
* `crates/bi-engine/src/mysql/mod.rs` و`crates/bi-engine/src/mysql/dialect.rs` (جديدان)
* **إضافة سطور فقط، بلا تعديل سطر موجود:** `crates/bi-engine/src/error.rs` و`crates/bi-engine/src/lib.rs` و`crates/bi-engine/Cargo.toml`. مسار `engine-output` يضيف إليها أيضاً، والتعارض فيها يُحل عند `git merge main` بإبقاء سطور الطرفين.

`sqlparser` ينتقل من dev-dependency إلى dependency. لا تلمس `template.rs` ولا أي crate آخر.

## قواعد خاصة بالمسار
* الفحص على AST من `sqlparser` وحده. يُمنع Regex ويُمنع البحث النصي في SQL لقرار أمني.
* ما يخص MySQL (اللهجة `MySqlDialect`، وقائمة الدوال الممنوعة) في `mysql/dialect.rs`. `guard.rs` عام ويأخذها منه. لا `trait` ولا `SourceKind` الآن: محرك واحد.
* الحارس يأخذ اسم قاعدة المشروع ويرفض أي اسم مؤهَّل بقاعدة غيرها.
* زيارة الـAST كاملة: الدالة الممنوعة تُرفض أينما كانت (في `SELECT` و`WHERE` و`ORDER BY` وداخل subquery وCTE و`UNION`).
* كل رفض له رمز ثابت في `EngineError`. ما لا يحلله `sqlparser` يعيد `sql_unsupported`.

## الشرائح (commit لكل شريحة على الأقل)

### 1. الاختبارات أولاً
اكتب اختبارات `guard.rs` كلها قبل التنفيذ، ثم commit لها وحدها (تفشل).
* **يُقبل:** `SELECT` بسيط، وCTE، و`UNION`، وsubquery، وJOIN، ودوال تجميع ونوافذ، و`db_x.table` حين `db_x` قاعدة المشروع، وأسماء Backticks، وناتج `template::render` فيه `?`.
* **يُرفض:** جملتان، و`INSERT` و`UPDATE` و`DELETE` و`DROP` و`CREATE` و`ALTER` و`TRUNCATE` و`SET` و`CALL` و`USE` و`SHOW` و`GRANT`، و`other_db.tbl` (في `FROM` وفي JOIN وداخل subquery)، و`INTO OUTFILE` و`INTO DUMPFILE`، و`LOAD_FILE` و`SLEEP` و`BENCHMARK` و`GET_LOCK` بأي حالة أحرف وفي أي موضع، و`SELECT ... FOR UPDATE`، و`SELECT ... INTO @var`، وتعليق تنفيذي `/*! ... */` يخفي جملة، ونص فارغ.

### 2. التنفيذ
`guard.rs` و`mysql/dialect.rs` حتى تمر كل الاختبارات.

## شرط القبول
* `just check` يمر في الـworktree (شغّل `cd frontend && npm ci` مرة واحدة قبله).
* الاختبار `crates/bi-engine/tests/metabase_risk.rs` ما زال يمر.
* التقرير يذكر كل حالة في قائمة "يُرفض" لم يستطع `sqlparser` تمثيلها، وكيف عولجت.
* لا ملف فوق ~350 سطراً من كود غير الاختبارات، ولا دالة فوق ~60 سطراً.
* تقرير الإغلاق حسب AGENTS.md، القسم و-11.
