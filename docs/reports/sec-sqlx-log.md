# تقرير إغلاق: sec-sqlx-log

المشكلة 4 في `docs/reports/security-review.md`: `sqlx` كان يكتب نص SQL لقاعدة المشروع في سجل الخادم. الآن لا يكتبه أبداً، لا في الاستعلام البطيء ولا في العادي.

## ما تغيّر

* `crates/bi-engine/src/mysql/session.rs`: `tuned` (المكان الوحيد الذي تُبنى فيه خيارات MySQL وMariaDB، للرابط وللحقول) يستدعي `disable_statement_logging()`، وهي في `sqlx` تساوي `log_statements(Off)` ثم `log_slow_statements(Off, ...)`. أضيف في الملف `log_probe` للاختبار فقط (مستقبِل `tracing` صغير يلتقط كل حدث بكل المستويات)، واختباران حيان. `prepare` لم يتغيّر.
* `crates/bi-engine/src/postgres/session.rs`: `connect_options` (مكان بناء خيارات PostgreSQL الوحيد) يستدعي `disable_statement_logging()`. اختباران حيان يستعملان `log_probe` أعلاه. `prepare` لم يتغيّر.
* `docs/reports/sec-sqlx-log.md`: هذا التقرير.

pool قاعدة التطبيق (SQLite) لم يُمس.

## قرارات

* **مكان الاختبار:** المحرك وليس `bi-server`، لأن `connect_options` و`pool` و`prepare` خاصة بالـcrate (`pub(crate)`). المحرك بلا `tracing-subscriber`، فكتبت أصغر ملتقط يلزم (`Subscriber` من `tracing` وحده، بلا مكتبة جديدة). `log_capture.rs` في الخادم لم يُعدَّل.
* **ملف الملتقط:** وضعته في `mysql/session.rs` (وحدة `log_probe` مشروطة بـ`cfg(all(test, any(feature = "live-db", feature = "live-postgres")))`) ويستعملها اختبار PostgreSQL، حتى لا أضيف ملفاً ولا أعدّل `lib.rs` خارج الملفات المسموحة. يبدو غريباً أن PostgreSQL يستورد من وحدة MySQL؛ إن فضّل المراجع ملفاً مستقلاً في المحرك فنقلها سطر `mod` واحد.
* **الشاهد:** كل اختبار بطيء يشغّل أولاً اتصالاً بخيارات `sqlx` الافتراضية (بلا ضبطنا) ويتأكد أن العلامة تظهر في الالتقاط، ثم يكرر بخيارات المحرك ويتوقع غيابها. فغياب العلامة لا يعني أن الالتقاط لا يرى شيئاً.

## الاختبار قبل الإصلاح وبعده

الاختباران في كل محرك (`a_slow_statement_leaves_no_sql_in_the_log` يشغّل `SELECT /* MIJHAR_LOG_MARKER */ SLEEP(1.2)` أو `pg_sleep(1.2)` عبر `sqlx` مباشرة، و`a_run_still_logs_its_result_line_without_the_sql` يمرّ بالمسار الكامل `executor::execute`).

**قبل** الإصلاح (commit `test(engine)` وحده) فشلا كلاهما على MySQL 8 وعلى PostgreSQL 17:

```
WARN sqlx::query: message=slow statement: execution time exceeded alert threshold summary="SELECT /* MIJHAR_LOG_MARKER */ …" db.statement="\n\nSELECT /* MIJHAR_LOG_MARKER */ SLEEP(1.2)\n" ... elapsed=1.188393709s slow_threshold=1s
DEBUG sqlx::query: summary="SELECT /* MIJHAR_LOG_MARKER */ …" db.statement="\n\nSELECT /* MIJHAR_LOG_MARKER */ n FROM numbers WHERE n <= 3\n" rows_returned=3 ...
INFO bi_engine::executor: message=query finished project_id=7 status="ok" rows=3 duration_ms=36
```

أي أن التسريب ليس للبطيء وحده: كل استعلام يُكتب بمستوى `DEBUG` بنصه كاملاً، وسطر `query finished` (بلا SQL) موجود أصلاً. لم أشغّل MariaDB قبل الإصلاح (توقف السكربت عند أول فشل في MySQL).

**بعد** الإصلاح نجحا: سجل الاستعلام البطيء فارغ تماماً (`log of the slow statement: ""`)، وسطر `query finished` ما زال يُكتب بلا العلامة، على MySQL 8 وMariaDB 11 وPostgreSQL 17.

## الفحوص

* `just test-db` (المنافذ 33533 و33534 و33535): ناجح كاملاً على MySQL 8 (212 اختباراً في المحرك و529 في الخادم) وMariaDB 11 (المقدار نفسه) وPostgreSQL 17 (196 في المحرك وبقية ملفات التكامل). الحاويات حُذفت.
* `just mem` (`PORT=8204`، MySQL 8.4 مؤقتة على 33536، حاوية `mijhar-sec-log-mem`): `OK`. على macOS: بعد البدء 13.6 MB، بعد الحمل 63.8 MB، بعد 60 ثانية هدوء **13.9 MB** (الميزانية 50 MB تُحسب على Linux فقط، فالأرقام اتجاه لا حكم). الحاوية و`target/release` حُذفا.
  * **ملاحظة:** `scripts/mem-load.sh` على `main` قديم: يرسل `"layout":"seamed"` عند إنشاء لوحة، والخادم يرفضه بـ422 منذ نقل التخطيط إلى إعدادات المؤسسة (`2649f19`). لإكمال القياس حذفت الحقل مؤقتاً من نسخة السكربت في الـworktree ثم استرجعتها (`git checkout`)، فلا تغيير فيه في هذا الفرع. يحتاج السكربت مساراً يصلحه.
* `just check` بعد `git merge main`: ناجح كاملاً (fmt وclippy و`cargo test --workspace` وtypecheck وlint واختبارات الواجهة 1474 والبناء). لا اختبار حي فيه لأنه بلا شبكة، والحي في `just test-db` أعلاه.

## هل المشكلة في 1.0.x؟

نعم، في MySQL وMariaDB: `v1.0.2` يبني خيارات الاتصال في `crates/bi-engine/src/mysql/session.rs` بلا أي تعطيل لسجل الاستعلامات، و`Cargo.lock` فيه `sqlx-core 0.9.1` نفسه. PostgreSQL غير موجود في 1.0.x. التعديل صغير (سطر واحد في `tuned`) فيمكن نقله إلى 1.0.x إن أراد المدير.

## افتراضات وأسئلة مفتوحة

* `disable_statement_logging()` بدل استدعاءين صريحين: هي في `sqlx` 0.9.1 تستدعيهما بالضبط (`Off` و`Off` بمدة صفر)، والعقد محفوظ.
* القاعدة لا تُسجّل الاستعلام في سجلها هي (general log في MySQL، `log_statement` في PostgreSQL) وهذا خارج نطاق مِجهَر.
