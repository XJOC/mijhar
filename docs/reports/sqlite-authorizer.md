# تقرير: sqlite-authorizer

الخطة 2.34، الحاجز الثاني. بعد الحارس صار SQLite نفسه يرفض كل ما ليس قراءة على كل اتصال بملف مشروع: `ATTACH` و`DETACH` و`VACUUM` (ومنه `VACUUM INTO` فلا يُنشأ ملف) وكل `PRAGMA` إلا ثلاثة، وكل كتابة وDDL ومعاملة، والدوال الممنوعة، وجدول `dbstat`. ومعه حدود لكل اتصال تحت الافتراضي. وافق المالك (2026-12-10) على `libsqlite3-sys` تبعيةً مباشرة بالإصدار نفسه وميزة `bundled` نفسها اللذين يجلبهما `sqlx`، فنسخة SQLite واحدة في الملف التنفيذي. قاعدة التطبيق (`bi-store`) لم تُمس: الـauthorizer على مشاريع SQLite وحدها.

## 1. ما تغيّر ملفاً ملفاً

* `Cargo.toml`: سطر `libsqlite3-sys = { version = "0.40", default-features = false, features = ["bundled"] }` تحت `[workspace.dependencies]` وسببه في تعليق. `Cargo.lock`: سطر في `bi-engine`، والإصدار 0.40.0 كما كان.
* `crates/bi-engine/Cargo.toml`: `libsqlite3-sys.workspace = true`.
* `scripts/approved-deps.txt`: سطر `cargo libsqlite3-sys`. **خارج ما ذكره المهمة نصاً**، لكن `check-rules` يفشل بدونه (رأس الملف: "Adding a line needs an approval line in PROJECT_PLAN.md section 3 first"، والسطر موجود).
* `PROJECT_PLAN.md`: القسم 3 (سطر التبعية بسببها)، والقسم 0 (سؤال المالك صار قراراً)، وجدول 2.34 (سطر المكتبات)، والقسم 7 (جدول الأمان وبند الجلسة وبند الحارس: الحارس أول حاجز وSQLite الثاني).
* `crates/bi-engine/src/sqlite/authorizer.rs` (جديد، 165 سطراً): كل `unsafe` في المشروع. `install` (يأخذ مقبض SQLite من `sqlx` بـ`lock_handle`)، و`set_limits` و`set_authorizer`، ودالة `authorize` التي يستدعيها SQLite، ودالة `allows` (قرار صافٍ بلا `unsafe` ولا ذعر). كل كتلة `unsafe` فيها تعليق SAFETY.
* `crates/bi-engine/src/sqlite/authorizer/tests/{mod,refusals,reading,limits,policy}.rs` (جديدة): 21 اختباراً (القسم 4).
* `crates/bi-engine/src/sqlite/session.rs`: `.after_connect(authorizer::install)` في `pool`، فلا يُسلَّم اتصال بلا حاجز: إن فشل التركيب أسقطه `sqlx` وأعاد المحاولة. وتعليق رأس الملف.
* `crates/bi-engine/src/sqlite/mod.rs`: `mod authorizer`.
* `crates/bi-engine/src/sqlite/dialect.rs`، `src/guard/sqlite_tests.rs`: تعليقان كانا يقولان إن الحارس الحاجز الوحيد.
* `crates/bi-engine/tests/sqlite_defence.rs`: التعليق والاسم (`the_session_options_alone_stop_...`): الاختبار صار الشاهد على أن خيارات الجلسة وحدها تترك `ATTACH` و`VACUUM INTO` مفتوحين، وهو سبب الحاجز. لم يُحذف منه شيء.
* `docs/deploy/install.md` (القسم 11 وحده): ما يرفضه SQLite نفسه، والحدود، وأن جدول R*Tree لا يُقرأ.
* `docs/tracks/sqlite-authorizer.md`، وسطر في `docs/progress.md`، وهذا التقرير.

## 2. ما يسمح به الـauthorizer وما يرفضه

يسمح (وكل ما عداه رفض، ومنه رمز عمل يضيفه SQLite لاحقاً): `SELECT` و`RECURSIVE`، و`READ` لكل جدول إلا `dbstat` ودوال `pragma_*` (غير ما يقرؤه الكتالوج)، و`FUNCTION` لكل دالة لا يمنعها الحارس (`dialect::is_forbidden_function`، القائمة نفسها في مكان واحد)، و`PRAGMA` لثلاثة: `table_xinfo` و`foreign_key_list` (الكتالوج يقرؤهما من الاتصالات نفسها) و`data_version` (FTS5 يسأله وهو يقرأ).

الحدود (`sqlite3_limit`) وسبب كل منها في تعليقه:

| الحد | القيمة | الافتراضي |
| --- | --- | --- |
| القيمة الواحدة (نص أو blob) | 32 MiB | 1 GB |
| طول الجملة | 1 MiB | 1 GB |
| عمق التعبير | 200 | 1000 |
| نمط `LIKE` | 4096 بايتاً | 50000 |
| `ATTACH` | 0 | 10 |
| خيوط العمل | 0 | 0 (يُثبَّت) |

## 3. ما قررته أثناء البناء ولم يكن في المهمة (مُجرَّب لا مُقدَّر)

| القرار | السبب |
| --- | --- |
| `READ` على `sqlite_*` يبقى مسموحاً (والحارس يمنعها للمستخدم) | أول محاولة منعت كل `sqlite_*` إلا جدول المخطط، فانكسر استعلام على ملف فيه `ANALYZE` بـ`access to sqlite_stat1.stat is prohibited`: SQLite نفسه يقرأ إحصاءاته عبر الـauthorizer. المنع صار على `dbstat` و`pragma_*` وحدهما، وفي `PRAGMA` على ما عدا الثلاثة |
| `PRAGMA data_version` مسموح | FTS5 يطلبه داخلياً مع كل استعلام على جدول نصي، فبلا السماح به يفشل كل جدول FTS5 بـ`authorization denied` (بُيّن بطبع استدعاءات الـauthorizer) |
| رفض دالة يعود برمز 1 لا 23 | SQLite يصوغ رفض الدالة بنفسه: `not authorized to use function: load_extension` برمز `SQLITE_ERROR`. بقية الرفض (`ATTACH` والكتابة والجداول) برمز 23. فالاختبار يفرّق بالرسالة |
| `VACUUM` و`VACUUM INTO` مرفوضان بلا رمز خاص | لا إجراء اسمه VACUUM في الـauthorizer: SQLite ينفذه بـ`ATTACH` داخلية فيرفضها الـauthorizer (والحد `ATTACH = 0` وراءها). جُرّب أن الملف لا يُنشأ |
| الحد `ATTACH = 0` مع الـauthorizer | كل منهما يكفي وحده لمنع `ATTACH`، واختبار يجرّب كلاً منهما بمفرده ثم الاثنين غائبين (الشاهد: يمر) |
| قيمة الحد 32 MiB | الحد في SQLite على القيمة التي تُبنى في الذاكرة لا على الصف كله (قُرئ `OP_Column` في المصدر): blob كبير غير مختار لا يتأثر. والاختبارات القائمة تمرّ بقيمة 20 MB وتفشل بـ80 MB و300 MB |
| فشل الـauthorizer عند الاتصال يُسقط الاتصال | `after_connect` من `sqlx`: يُغلق الاتصال ويحاول من جديد، فلا اتصال بلا حاجز يُسلَّم |
| الاختبارات في `authorizer/tests/` لا ملفاً واحداً | `check-rules` يحسب ملف اختبار خارج `tests/` ولا `#[cfg(test)]` فيه كأنه إنتاج (حد 350 سطراً وحظر `serde_json::Value`). صارت خمسة ملفات حسب المسؤولية، والصفوف تُقارَن نصاً |

## 4. الاختبارات (على ملفات SQLite حقيقية، والحارس خارج الطريق: كل جملة إلى اتصال من pool المحرك مباشرة)

* **الرفض من SQLite نفسه (رمز 23):** 26 جملة كتابة وDDL ومعاملة ونقطة حفظ (حتى `SELECT 1; DELETE ...` تُرفض عند الجملة الثانية)؛ `ATTACH` بخمسة أشكال و`DETACH` و`VACUUM` و`VACUUM INTO` بلا ملف جديد وبلا تغيير في الملف الآخر؛ 24 صيغة `PRAGMA` و`pragma_*` منها ما يرفع حد الذاكرة (`hard_heap_limit = 0`) ويطفئ `query_only`، وتمر الثلاثة المسموحة؛ `dbstat`. والدوال الممنوعة (14 جملة) برسالتها. جدول R*Tree يُرفض ويبقى غيره.
* **كل حاجز وحده:** الـauthorizer وحده يمنع `ATTACH` (23)، والحد وحده يمنعه (رمز 1)، وبلا الاثنين يمر (الشاهد). و`load_extension`: رفض الـauthorizer يُسمّي الدالة، ورفض المكتبة بلا اسم.
* **القراءة كما كانت:** ربط وتجميع وview وCTE تعاودي ونوافذ ودوال JSON والتاريخ والنص ومعاملاتها (`->>`) و`LIKE` و`GLOB` وFTS4 وFTS5 وجدول بمفتاح AUTOINCREMENT وملف فيه `ANALYZE`، والكتالوج كاملاً (أعمدة وعلاقات وview).
* **كل اتصال:** ثلاثة اتصالات معاً ثم المعاد من الـpool ثم اتصال من pool جديد بعد الإغلاق، كلها ترفض. وقراءة الحدود الستة من الاتصال بـ`sqlite3_limit(.., -1)`.
* **الحدود:** قيمة 20 MB تمر و40 MB تفشل (`printf` و`replace` والضم)؛ جملة أقل من 1 MiB تمر وبـ1 MiB تفشل؛ سلسلة 150 معاملاً تمر و300 تفشل؛ نمط `LIKE` 4096 يمر و4097 يفشل. والاتصال يكمل بعد كل فشل.
* **السجل:** جملة `ATTACH` مرفوضة تكتب رمز النتيجة 23 وحده، لا نصها ولا مسار الملف ولا اسماً فيها.
* **القرار الصافي:** كل رمز إجراء من -2 إلى 64 ومعه `i32::MAX` و`i32::MIN` ما عدا الأربعة مرفوض؛ وأسماء بلا قراءة (NULL أو غير UTF-8) مرفوضة؛ ودوال الـauthorizer تساوي دوال الحارس.
* الاختبارات الـ41 تحت `sqlite::` في `bi-engine` مرّت 6 مرات متتالية بلا تقطّع.

## 5. نتائج الفحوص

| الفحص | النتيجة |
| --- | --- |
| `just check` بعد دمج `main` فيه | نجح كاملاً (`check-rules` مع اختباره الذاتي، و`fmt`، و`clippy -D warnings`، و`test`، وتحقق الواجهة و`lint` و`test` و`build`): Rust 1869 اختباراً ناجحاً و0 فاشل، والواجهة 1978 اختباراً (259 ملفاً) |
| `cargo test --workspace` قبل دمج `main` (آخر commit للشيفرة وقتها) | 1821 اختباراً ناجحاً و0 فاشل |
| حجم `target/release/mijhar` (بلا `frontend/dist`، قبل وبعد على أساس `main` نفسه) | 22,743,376 إلى 22,760,704 بايتاً: **+17,328 بايتاً (17 KB، +0.08%)**. نسخة SQLite واحدة (`sqlite3_open_v2` مرة واحدة في `nm`)، و`cargo tree -i libsqlite3-sys` يُظهر 0.40.0 واحدة تحت `bi-engine` و`sqlx-sqlite`. أكبر من "بضع KB" التي توقعتها المهمة؛ لم أحلل من أين جاءت الزيادة |
| `just mem` على MySQL 8.4 مؤقتة (33641، حاوية `mijhar-sqlauth-mem` حُذفت)، `PORT=8301`، هدوء 60 ثانية، macOS | OK: بعد البدء 14.2 MB، وبعد الحمل 57.2، وبعد الهدوء 14.0 (الحد 50 بعد الهدوء). الطلبات الـ216 كلها كما هو متوقع |
| `just mem` بـ`MEM_KIND=sqlite` على `scripts/mem-seed.sqlite.sql` (200,000 صف، ملف 22 MB) | OK: 14.3 بعد البدء، و34.0 بعد الحمل، و14.6 بعد الهدوء. الطلبات الـ216 كلها كما هو متوقع. زمن الدفعة 14 ثانية |
| `just test-db` (MySQL وMariaDB وPostgreSQL) | **لم يُشغَّل**: لم يُمس غير مسار SQLite، وجلسات MySQL وPostgreSQL كما هي |
| `just mem-linux` | **لم يُشغَّل** (الذاكرة على Linux فوق الحد أصلاً ومؤجلة) |

## 6. الافتراضات والأسئلة المفتوحة

* **جدول R*Tree لم يعد يُقرأ** (ويُترك من قائمة الجداول): وحدته تُجهّز `INSERT` على جداولها الخلفية عند أول استعمال، والـauthorizer يرفض كل كتابة. كان يُقرأ قبل هذا المسار. ملفات GeoPackage وSpatiaLite تستعمله. الحل لو لزم: السماح بـ`INSERT` على اسم جدول يطابق `*_node` و`*_rowid` و`*_parent` (أضعف: كتابة مسموحة بالاسم، يوقفها بعدها فتح الملف للقراءة و`query_only`)، أو إعادة `SQLITE_IGNORE` لها (فتنجح الكتابة المحجوبة صامتة). لم أفعل أياً منهما بلا قرارك. اختبار `an_rtree_table_cannot_be_read_and_the_rest_of_the_file_can` يثبّت الوضع الحالي.
* **view تستدعي دالة ممنوعة صارت ترفض** حتى لو لم يكتبها المستخدم (`zeroblob` و`randomblob` و`changes` و`sqlite_*`): الـauthorizer يرى الدوال داخل جسم الـview، والحارس لا يراها. view كهذه نادرة، والكتالوج كان يتركها إن فشلت.
* **قيمة بين 32 MiB والحد القديم** تُرفض الآن عند اختيار عمودها. أي ملف فيه صور أكبر من ذلك يحتاج رفع الحد (ثابت `LIMITS` في `authorizer.rs`).
* **`PRAGMA table_xinfo` و`foreign_key_list` و`data_version`** مسموحة للـauthorizer لأن المحرك نفسه يحتاجها، ويبقى الحارس يمنعها للمستخدم. لا ترفع شيئاً ولا تكشف مساراً.
* **رفض الدالة برمز 1**: يُسجَّل `result_code=1` كأي فشل استعلام، فلا سطر سجل يخص "الحارس فاته شيء". رفض الجداول وغيرها (23) يُسجَّل برمز 23. لم أضف سطر تحذير: الكتالوج نفسه يستدعي رفضاً لكل view لا تُقرأ فيكثر الضجيج.
* **`docs/parallel-streams.md`** (يكتبه المدير): سطر "ينتظر مكاناً لمسار Rust: `libsqlite3-sys`" لم أمسّه، وصار قديماً بهذا الدمج.
