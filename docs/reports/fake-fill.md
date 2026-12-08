# تقرير الإغلاق: fake-fill

## ما تغيّر
* `scripts/fake-fill.sh` (جديد): يملأ كل جداول قاعدة محلية فارغة بصفوف عشوائية حسب نوع كل عمود، بـ`INSERT ... SELECT` واحد لكل جدول من تسلسل أرقام. يرفض host غير محلي، ومحرك Docker بعيد، وقاعدة فيها جدول غير فارغ. العميل يعمل داخل الحاوية بـ`docker exec`، وكلمة المرور تمر في بيئته (`MYSQL_PWD`) لا في سطر الأمر.
* `scripts/fake-fill.compose.yml` (جديد): MariaDB 11.4 باسم compose `mijhar-trial-db`، على `127.0.0.1:33301` (`TRIAL_DB_PORT`)، والبيانات في volume `data`.
* `scripts/fake-fill.init.sql` (جديد): ينشئ `reader` بلا صلاحيات عند أول تشغيل. الصلاحية `SELECT` تُعطى لكل قاعدة عند إنشائها (الوثيقة، الخطوة 2)، حتى لا يرى `reader` مخطط `mysql`.
* `docs/deploy/local-trial.md` (جديد): الخطوات الست للمالك، وما لا تغطيه التجربة.
* `docs/reports/fake-fill.md`: هذا التقرير.

## بوابة الجودة (البند د)
* `just check` كاملاً بعد آخر تعديل، ومرة ثانية بعد `git merge main` (دخل `import-text-cards`): نجح في المرتين. يشمل `check-rules` (self-test وOK)، و`cargo fmt --check`، و`cargo clippy -D warnings`، و`cargo test --workspace` (22 مجموعة، 0 فشل)، و`npm run typecheck`، و`npm run lint`، و`npm run test` (311 نجح)، و`npm run build`.
* البناء في المجلد المشترك (`CARGO_TARGET_DIR=../target`) بعد `cargo clean -p bi-engine -p bi-store -p bi-server -p metabase-import`.
* `shellcheck`: **غير مثبت على الجهاز، لم يُشغَّل.** شُغّل `bash -n` فقط.
* `just mem`: لا يلزم، المسار لا يمس مسار الاستعلام.

## التحقق على الحاوية (MariaDB 11.4.14)
مخطط اختبار صنعته: جدول فيه كل الأنواع (`TINYINT` بإشارة وبلا إشارة، `SMALLINT`، `MEDIUMINT`، `INT`، `BIGINT`، `BIGINT UNSIGNED`، `DECIMAL(10,2)` و`DECIMAL(3,3)`، `DOUBLE`، `TINYINT(1)`، `CHAR(2)`، `VARCHAR` قصير وطويل وفريد وlatin1، `TEXT`، `DATE`، `DATETIME`، `TIMESTAMP`، `JSON`، `BIT(8)` و`BIT(1)`، `ENUM` فيه قيمة بفاصلة وقيمة بعلامة اقتباس، `SET`، `TIME`، `YEAR`، عمود مولّد)، و`orders` بمفتاح أجنبي إلى `customers`، و`order_tags` بمفتاح مركّب، وجدول `GEOMETRY NOT NULL`، وجدول `GEOMETRY NULL`، وview.

* **التشغيل:** `filled 4 tables with 8000 rows, skipped 1`، والمتروك `shapes (unsupported column type)`. الوقت 1.7 ثانية.
* **العدد:** 2000 في كل جدول مملوء، و0 في `shapes`. `--rows 1` أعطى 4 صفوف، و`--rows 10` أعطى 40، و`--rows 100000` أعطى 400000 في 3.4 ثانية.
* **JOIN:** `orders JOIN customers` أعطى 2000 صفاً. الـview أعطت 1251 عميلاً.
* **التواريخ:** `DATE` من 2024-12-09 إلى 2026-12-08، و`DATETIME` و`TIMESTAMP` بين 2024-12-09 و2026-12-08، واليوم 2026-12-08.
* **NULL:** 5.4% و4.5% و5.3% في ثلاثة أعمدة.
* **الأنواع:** `TINYINT(1)` قيمتان 0 و1؛ `TINYINT` حتى 127 و`UNSIGNED` حتى 255؛ `DECIMAL(3,3)` أقصاه 0.999؛ `JSON_VALID` صحيح في 1910 من 1910؛ `BIT(8)` من 0 إلى 255؛ `ENUM` أربع قيمه (485 إلى 508 لكل منها)؛ `SET` ثماني تركيبات؛ العمود المولّد يطابق تعبيره في 2000 من 2000؛ `VARCHAR(20)` 8 قيم؛ عمود latin1 كلمات إنجليزية فقط.
* **الترابط:** `status` مع `ENUM` أعطيا 32 تركيبة من 32 ممكنة. أول نسخة استعملت `CRC32` فأعطت كل قيمة `ENUM` 500 بالضبط، لأن `CRC32` خطي فتتكرر الأنماط بين الأعمدة؛ استبدلته بـ`MD5`.
* **الـseed:** `CHECKSUM TABLE` متطابق في تشغيلين بالـseed 1، ومختلف بالـseed 2. أول نسخة استعملت `NOW()` فاختلف جدول فيه أوقات؛ صارت الأوقات تُعدّ من نهاية اليوم.
* **تشغيل ثانٍ:** رُفض: `refusing ff_test: these tables already hold rows:` ثم أسماء الجداول الأربعة، والخروج 1.
* **host غير محلي:** `FAKE_DB_HOST=10.0.0.5` رُفض: `FAKE_DB_HOST must be 127.0.0.1 or localhost`. و`DOCKER_HOST=tcp://10.0.0.5:2375` رُفض كذلك.
* **قاعدة غير موجودة:** `nope has no tables, or this user cannot see it`. و`--rows 0` رُفض.
* **reader:** `SELECT` نجح (2000)، و`INSERT` رُفض بـ`ERROR 1142`، و`SHOW DATABASES` لا يعرض إلا القاعدة الممنوحة و`information_schema`.
* **الـvolume:** بعد `down` ثم `up` بقيت 2000 صف.
* **طريقة التحميل أ:** تفريغ `mariadb-dump --no-data --skip-triggers` داخل الحاوية في أنبوب إلى قاعدة جديدة، ثم التعبئة: `filled 4 tables with 2000 rows`.
* **مِجهَر على الحاوية (الخطوة 4):** بنيت `bi-server --features dev-login`، و`create-admin`، ثم `dev-login` أعاد 303، وإنشاء مشروع بـ`mysql://reader:reader@127.0.0.1:33301` نجح، و`/schema` عرض الجداول، و`preview-sql` باستعلام فيه `JOIN` وفلتر تاريخ و`GROUP BY` أعاد 8 مجموعات.

## التحقق على MySQL 8.4
`scripts/test-db.compose.yml` باسم compose `mijhar-fakefill-mysql` ومنفذ 33311، الخدمة `mysql` وحدها، والمخطط نفسه: كل الفحوص أعلاه بالنتائج نفسها (القيم نفسها حرفياً، والـseed متطابق ومختلف كما يجب، و`--rows 100000` في 5.7 ثانية). حُذفت الحاوية بعد الفحص (`down -v`).

## ما لم يُشغَّل
* `shellcheck` (غير مثبت).
* الخطوة 5 في الوثيقة (`metabase-import` على التصدير الحقيقي): تقرأ `target/metabase-export` الممنوع على المسار. أوامرها مأخوذة من `tools/metabase-import/src/main.rs` ونص التقرير في `report.rs`.
* طريقة التحميل أ من خادم MySQL حقيقي بعيد، وطلب كلمة المرور التفاعلي (`-p`): جُرّب الأنبوب على الحاوية نفسها بكلمة مرور في الأمر.

## الافتراضات
* **`FAKE_DB_CONTAINER` متغير خامس لم يذكره ملف المسار.** جهاز المالك بلا عميل MySQL، والمسار يطلب العميل داخل الحاوية، فالسكربت يشغّله بـ`docker exec` في الحاوية التي يسميها هذا المتغير (افتراضياً حاوية التجربة). لذلك `FAKE_DB_HOST` و`FAKE_DB_PORT` كما تُرى من داخل الحاوية (`127.0.0.1:3306`)، لا المنفذ 33301.
* **الحماية على `DOCKER_HOST`** إضافة: محرك Docker بعيد يجعل `127.0.0.1` خادماً بعيداً.
* **قاعدة `_id` تُطبَّق على الأعمدة الرقمية والنصية فقط**، والرقم لا يتجاوز حد نوع العمود. الأعمدة الفريدة لها الأولوية عليها.
* **الأعمدة الفريدة غير الرقمية:** النص رقم الصف نصاً، و`DATE` اليوم ناقص n يوماً، و`DATETIME` نهاية اليوم ناقص n دقيقة. فعمود تاريخ فريد مع أكثر من 730 صفاً يتجاوز 24 شهراً.
* **`TIME` و`YEAR`** مدعومان مع أنهما ليسا في القائمة، لأنهما شائعان في الـmigrations. `BINARY` و`BLOB` و`GEOMETRY` و`UUID` غير معروفة: `NULL` إن قبل العمود، وإلا يُترك الجدول.
* **خطأ الإدخال لا يُطبع**، لأن رسالة MySQL قد تذكر القيمة (`Duplicate entry ...`). الجدول الذي فشل إدخاله يظهر في المتروكة بسبب `insert failed`.
* **الـseed نفسه يعطي البيانات نفسها في اليوم نفسه** فقط، لأن التواريخ تُعدّ من اليوم كما يطلب المسار.
* **الوثيقة تكتب `docker-compose`** لأن جهاز المالك فيه هو لا `docker compose`، مع سطر للآخر.

## أسئلة مفتوحة
* لا شيء يمنع الاستعمال.
