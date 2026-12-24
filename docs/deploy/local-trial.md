# تجربة النقل على جهازك ببيانات وهمية

الغرض: أن تفتح لوحات Metabase المنقولة في مِجهَر على جهازك، دون أي صف حقيقي. الجداول والأعمدة حقيقية (مخطط قواعدك بلا صفوف)، والصفوف يملؤها `scripts/fake-fill.sh` عشوائياً حسب نوع كل عمود.

يلزم Docker على الجهاز، وأدوات البناء في `docs/deploy/install.md` القسم 5 (Rust وNode.js و`just`). لا يلزم عميل MySQL على الجهاز: كل أوامر القاعدة تعمل داخل الحاوية. كل الأوامر من جذر المستودع.

على جهاز فيه `docker compose` بدل `docker-compose`، اكتب الأول حيث يرد الثاني.

## 1. شغّل الحاوية

```sh
docker-compose -f scripts/fake-fill.compose.yml up -d --wait
```

MariaDB 11 على `127.0.0.1:33301`، ولا يصل إليها أحد من خارج جهازك. لتغيير المنفذ: `TRIAL_DB_PORT=33401` قبل الأمر. فيها مستخدمان:

| المستخدم | كلمة المرور | لمن |
| --- | --- | --- |
| `root` | `trial` | تحميل المخطط والتعبئة |
| `reader` | `reader` | مِجهَر، وله `SELECT` فقط |

اختصار تستعمله الخطوات التالية، في الطرفية نفسها:

```sh
trialdb() { docker exec -i -e MYSQL_PWD=trial mijhar-trial-db-mariadb-1 mariadb -uroot --default-character-set=utf8mb4 "$@"; }
```

## 2. أنشئ قاعدة لكل قاعدة في Metabase وحمّل مخططها

لكل قاعدة (المثال `sales`؛ كرّر بالاسم الحقيقي):

```sh
trialdb -e "CREATE DATABASE sales; GRANT SELECT ON sales.* TO 'reader'@'%';"
```

ثم حمّل المخطط بإحدى طريقتين.

**أ. من الخادم الحقيقي بلا صفوف.** يعمل التفريغ داخل الحاوية ويذهب مباشرة إلى القاعدة الجديدة، فلا يُكتب ملف على جهازك. ضع عنوان الخادم ومستخدماً يقرأ واسم القاعدة هناك، وأدخل كلمة مروره حين تُطلب:

```sh
docker exec -it mijhar-trial-db-mariadb-1 sh -c \
  'mariadb-dump --no-data --skip-triggers -h db.example.com -u USER -p REAL_DB | mariadb -uroot -ptrial sales'
```

`--no-data` يعني أن الأمر لا يقرأ أي صف. التفريغ من MySQL 8 يُحمَّل كما هو، فالحاوية تعرف ترتيبات MySQL مثل `utf8mb4_0900_ai_ci`.

إن رفض التفريغ شهادة TLS الخادم (`certificate verify failed`)، فشهادته موقّعة ذاتياً: أضف `--skip-ssl-verify-server-cert` بعد `mariadb-dump` إن كنت تثق بالشبكة بينك وبينه.

**ب. من migrations المشروع.** في مجلد المشروع، مثلاً Laravel:

```sh
php artisan config:clear
DB_CONNECTION=mysql DB_HOST=127.0.0.1 DB_PORT=33301 DB_DATABASE=sales DB_USERNAME=root DB_PASSWORD=trial \
  php artisan migrate --force
```

متغيرات سطر الأمر تغلب ملف `.env` في Laravel. لا تشغّل `--seed`.

الـmigrations لا تعيد دائماً مخطط الخادم الحقيقي كما هو. ثلاثة أعطال شائعة:
* **جدول من حزمة في `vendor`** نُشر على الخادم بـ`vendor:publish` ولم يُحفظ في المستودع: migration لاحقة تفشل بـ`Table ... doesn't exist`.
* **صيغة MySQL 8 فقط**، مثل فهرس على تعبير `(COALESCE(...))`، ترفضها MariaDB.
* **مفتاح أجنبي إلى جدول تنشئه migration لاحقة.**

في هذه الحالات الطريقة أ أدق، لأنها تنقل المخطط كما هو على الخادم.

الـmigrations تترك صفوفاً في جدول `migrations`، وأحياناً في جداول تملؤها هي (الأدوار مثلاً). السكربت في الخطوة 3 يرفض قاعدة فيها جدول غير فارغ ويطبع أسماءها؛ أفرغها ثم أعد الخطوة 3:

```sh
trialdb sales -e "TRUNCATE migrations;"
```

## 3. املأ كل قاعدة

```sh
export FAKE_DB_USER=root FAKE_DB_PASSWORD=trial
scripts/fake-fill.sh --database sales
```

يكتب 2000 صف في كل جدول. `--rows 20000` لعدد آخر (الحد مليون)، و`--seed 2` لبيانات أخرى. الـseed نفسه في اليوم نفسه يعطي الصفوف نفسها.

آخر سطر يطبع عدد الجداول المملوءة والصفوف، ثم الجداول المتروكة إن وُجدت مع السبب: نوع عمود لا يعرفه السكربت ولا يقبل `NULL` (مثل `GEOMETRY`)، أو إدخال رفضته القاعدة.

**حماية:** السكربت يرفض أي `FAKE_DB_HOST` غير `127.0.0.1` و`localhost`، ويرفض قاعدة فيها جدول غير فارغ، ولا خيار لتجاوز ذلك. فلا يمكن أن يخلط صفوفاً وهمية بصفوف حقيقية إن شُغّل على خادم حقيقي بالخطأ.

ما يكتبه في كل عمود:
* المفتاح الأساسي والأعمدة الفريدة: رقم الصف.
* عمود له مفتاح أجنبي، أو اسمه ينتهي بـ`_id`: رقم بين 1 وعدد الصفوف، فتجد `JOIN` صفوفاً.
* التواريخ: موزعة على آخر 24 شهراً حتى اليوم.
* `VARCHAR` طوله 32 أو أقل: واحدة من 8 قيم (`active` و`pending` و`paid` و`closed` و`نشط` و`معلق` و`مدفوع` و`مغلق`)، حتى يجد التجميع والفلتر قيماً متكررة.
* بقية النصوص: كلمات عشوائية بالعربية والإنجليزية.
* `ENUM` و`SET`: من قيمها المعرّفة. `JSON`: كائن صالح.
* عمود يقبل `NULL`: `NULL` في نحو 5% من الصفوف.
* الأعمدة المولّدة (`GENERATED`) تحسبها القاعدة.

## 4. شغّل مِجهَر وأنشئ مشروعاً لكل قاعدة

ابنِ الواجهة مرة واحدة، فالخادم يقدّمها:

```sh
(cd frontend && npm ci && npm run build)
```

متغيرات الخادم، ورابط لكل قاعدة باسم تختاره (المثال `SALES_DB_URL`)، في الطرفية التي تشغّل منها الخادم:

```sh
export DATABASE_PATH=target/trial.db PUBLIC_URL=http://localhost:8080 BIND_ADDR=127.0.0.1:8080
export SALES_DB_URL=mysql://reader:reader@127.0.0.1:33301
```

أول مدير، ثم الخادم بدخول التطوير (بلا OIDC؛ هذه الميزة لا تُبنى إلا في نسخة تطوير):

```sh
cargo run -p bi-server --features dev-login -- create-admin --email you@example.com
cargo run -p bi-server --features dev-login
```

افتح `http://localhost:8080/api/v1/auth/dev-login?email=you@example.com` في المتصفح، فتدخل مديراً.

من شاشة الإدارة أضف قاعدة بيانات لكل قاعدة (المشاريع تنشئها أداة النقل من مجموعات Metabase):
* **المعرّف:** `sales`. تحتاجه في الخطوة 5.
* **اسم متغير البيئة لرابط الاتصال:** `SALES_DB_URL`.
* **اسم قاعدة البيانات:** `sales`.

مشروع جديد بعد تشغيل الخادم يلزمه متغير جديد: أوقف الخادم (`Ctrl+C`)، وأضف `export`، ثم شغّله.

## 5. انقل اللوحات

التصدير في `target/metabase-export` (`docs/deploy/metabase.md`). أوقف الخادم وخذ [نسخة احتياطية](backup.md) قبل أول معاينة. قد يترقّى ملف قاعدة مِجهَر عند فتحه لتطبيق الترحيلات المعلّقة. لا تحفظ الأداة محتوى النقل إلا مع `--apply`.

```sh
cargo run -p metabase-import -- --export target/metabase-export --db target/trial.db
```

كل سؤال بلا `--map` يظهر في التقرير بسبب "قاعدتها في Metabase رقم N، ولا خيار --map لها". من هذه الأرقام اعرف رقم كل قاعدة، ثم أعد التجربة الجافة بـ`--map` لكل قاعدة:

```sh
cargo run -p metabase-import -- --export target/metabase-export --db target/trial.db \
  --map 2=sales --map 5=crm
```

إن رضيت بالتقرير، الأمر نفسه مع `--apply`:

```sh
cargo run -p metabase-import -- --export target/metabase-export --db target/trial.db \
  --map 2=sales --map 5=crm --apply
```

شغّل الخادم كما في الخطوة 4، وافتح اللوحات.

المشاريع والمجلدات تُنشأ من مجموعات Metabase، ولا علاقة لها بالقواعد (`docs/deploy/metabase.md`). مخزن تجربة نُقل إليه بنسخة أقدم من الأداة لا تتعرف عليه هذه النسخة، فتكتب كل لوحة مرة ثانية: احذفه (الخطوة 6، سطر `rm`) وابدأ من الخطوة 4.

التقرير فيه أسماء الأسئلة والأعمدة، فيبقى على جهازك (`docs/deploy/metabase.md`).

## 6. احذف كل شيء

```sh
docker-compose -f scripts/fake-fill.compose.yml down -v
rm -f target/trial.db target/trial.db-wal target/trial.db-shm
```

`down` وحده يوقف الحاوية ويُبقي القواعد، فتعود بها `up`. `down -v` يحذفها.

## ما لا تغطيه التجربة

* **الأرقام بلا معنى.** المجاميع والمتوسطات والاتجاهات عشوائية. التجربة تثبت أن السؤال يعمل وأن اللوحة ترسمه، لا أن رقمه صحيح.
* **سؤال يعتمد على قيمة محددة يرجع فارغاً** في الغالب، مثل `WHERE status = 'refunded'` أو `WHERE city = 'الرياض'`. العمود القصير يحمل 8 قيم ثابتة فقط (أعلاه)، فيطابق `paid` مثلاً، ولا يطابق غيرها.
* **العلاقات تقريبية.** عمود `_id` يشير إلى رقم صف موجود، لكن عمود ربط باسم آخر (مثل `owner` أو `parent`) يأخذ قيمة نوعه العادية فقد لا يطابق شيئاً.
* **الخادم MariaDB لا MySQL.** سؤال يستعمل دالة خاصة بـMySQL 8 قد يفشل هنا ويعمل على الخادم الحقيقي.
* **الأداء.** 2000 صف لا تقيس سرعة سؤال على ملايين الصفوف.
