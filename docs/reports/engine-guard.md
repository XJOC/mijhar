# تقرير الإغلاق: مسار engine-guard

دُمج المسار في `main` بـ`--ff-only` عند `010e9cd` بعد نجاح `just check` كاملاً. توجد أربعة بنود تنتظر قرار المدير في قسم «قرارات للمدير».

## ما تغيّر
* `crates/bi-engine/src/guard.rs` (جديد): الدالة `check(sql, project_db)`. تمرّ مرة واحدة على رموز `sqlparser` ثم تحلّل الجملة ثم تزور الـAST كاملاً. فيه 161 سطراً من غير الاختبارات، و25 اختباراً.
* `crates/bi-engine/src/mysql/mod.rs` (جديد): يعلن عن `dialect` فقط.
* `crates/bi-engine/src/mysql/dialect.rs` (جديد): `MySqlDialect`، وقائمة الدوال الممنوعة الأربع، وفحص تعليق `/*M!` الخاص بـMariaDB.
* `crates/bi-engine/src/error.rs`: أُضيفت 9 رموز هي `sql_empty` و`sql_unsupported` و`sql_multiple_statements` و`sql_not_select` و`sql_foreign_database` و`sql_forbidden_function` و`sql_into` و`sql_locking` و`sql_executable_comment`. سطور مضافة فقط، بلا تعديل سطر موجود.
* `crates/bi-engine/src/lib.rs`: سطران مضافان هما `pub mod guard;` و`mod mysql;`.
* `crates/bi-engine/Cargo.toml`: نُقل `sqlparser` إلى dependencies مع ميزة `visitor`، وأُضيف `tracing`.
* `Cargo.lock`: تغيّر تبعاً لذلك، وأُضيف إليه `sqlparser_derive`.

## نتائج الفحوص
* **`cargo fmt --all -- --check`:** نجح.
* **`cargo clippy --workspace --all-targets -- -D warnings`:** نجح.
* **`cargo test --workspace`:** نجح. اختبارات وحدة `bi-engine` 49 (منها 25 للحارس)، و`crates/bi-engine/tests/metabase_risk.rs` ما زال يمر.
* **`npm run typecheck` و`npm run lint` و`npm run build`:** نجحت كلها.
* **`just check` بعد `git merge main`:** نجح. لم يكن `main` قد تقدّم، فالدمج لم يغيّر شيئاً.
* **`just mem`:** لم يُشغَّل، لأن المسار لا يمس التنفيذ ولا القراءة من القاعدة.

## حالات «يُرفض» التي لا يمثلها `sqlparser`
* `INTO OUTFILE` و`INTO DUMPFILE` في الموضعين لا يحللها `sqlparser`، فتُرفض بـ`sql_unsupported`.
* `INTO @var` بعد `FROM` لا يُحلَّل، فيُرفض بـ`sql_unsupported`. أما الصيغة التي قبل `FROM` فتُرفض بـ`sql_into`.
* `LOCK IN SHARE MODE` لا يُحلَّل، فيُرفض بـ`sql_unsupported`. أما `FOR UPDATE` و`FOR SHARE` فتُرفض بـ`sql_locking`.
* تعليق `/*! ... */` يحوّله `sqlparser` نفسه إلى رموز عادية، فيُفحص ما بداخله مثل باقي الجملة. مثال ذلك `/*!; DROP ...*/` الذي يُرفض بـ`sql_multiple_statements`.

## قرارات للمدير
1. **ميزة `visitor` في `sqlparser`:** تجلب `sqlparser_derive`، وهي من مشروع `sqlparser` نفسه وتعمل وقت البناء فقط، لكنها غير مكتوبة في القسم 3. بدونها تلزم زيارة يدوية لكل أنواع `Expr`، وهذا أقل أماناً. المطلوب: سطر موافقة في القسم 3.
2. **فحصان لم يطلبهما ملف المسار نصاً، ويُرفضان بـ`sql_executable_comment`:**
   * `/*M! ... */`: تنفّذه MariaDB، بينما يبقيه `sqlparser` تعليقاً.
   * تلميحات `/*+ ... */`: مثل `MAX_EXECUTION_TIME` الذي يتجاوز مهلة الجلسة.
3. **اسم القاعدة يُقارن بحالة الأحرف:** فيُرفض `DB_X.t` حين تكون قاعدة المشروع `db_x`، لأن MySQL على Linux يفرّق بين حالات الأحرف في أسماء القواعد.
4. **ترجمة الرموز الجديدة:** ليس لها مفاتيح في `ar.json` بعد، لأنه خارج حدود المسار.

## ما بقي
لم يُحذف الـworktree `../mijhar-wt/engine-guard` ولا `target/` فيه، وينتظران التنظيف.
