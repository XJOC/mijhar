# تثبيت مِجهَر

مِجهَر ملف تنفيذي واحد اسمه `mijhar` يقدّم الواجهة والـAPI معاً، وقاعدته ملف SQLite واحد. يعمل خلف reverse proxy يقدّم HTTPS، لأن كوكي الجلسة `Secure` ولا يرسلها المتصفح على HTTP إلا إلى `localhost`.

طريقتان للتثبيت: الملف التنفيذي مع systemd (القسم 3)، أو صورة Docker (القسم 4). ملف البيئة (القسم 2) وأول مدير (القسم 5) مشتركان.

## 1. البناء

يلزم Rust 1.100 أو أحدث، وNode.js 22، و`just`. من جذر المستودع:

```sh
just release
```

الأمر يبني الواجهة (`frontend/dist`) ثم الخادم الذي يضمّها وقت الترجمة. الناتج ملف واحد: `target/release/mijhar`. ابنِه على نظام الخادم نفسه (Linux) أو استعمل Docker.

إن بُني الخادم بلا `frontend/dist` (مثل `cargo build --release` وحده) فالملف يعمل ويقدّم `/api` فقط، ويكتب عند الإقلاع:

```text
built without frontend/dist: only /api is served
```

## 2. ملف البيئة

انسخ `.env.example` من المستودع واملأه. كل متغير موثّق فيه. أهمها:

| المتغير | المعنى |
| --- | --- |
| `PUBLIC_URL` | الرابط الذي يفتحه المستخدم، بلا مسار (مثل `https://bi.example.com`). الطلبات التي تغيّر شيئاً تُرفض من غيره. |
| `OIDC_ISSUER_URL` و`OIDC_CLIENT_ID` و`OIDC_CLIENT_SECRET` | مزود الدخول. سجّل عنده رابط العودة `<PUBLIC_URL>/api/v1/auth/oidc/callback`. |
| `ALLOWED_EMAIL_DOMAINS` | اختياري: نطاقات البريد المسموحة. |
| `MAX_CONCURRENT_QUERIES` | اختياري: عدد الاستعلامات المتزامنة على الخادم كله. الافتراضي 4. |
| `BIND_ADDR` و`DATABASE_PATH` | عنوان الاستماع ومسار قاعدة SQLite. ملف systemd وصورة Docker يضبطانهما، فلا تضعهما في ملف البيئة. |

**رابط قاعدة كل مشروع** متغير في الملف نفسه، اسمه ما تكتبه في حقل "متغير البيئة" عند إضافة المشروع من شاشة الإدارة. مثلاً مشروع اسم متغيره `SALES_DB_URL`:

```sh
SALES_DB_URL=mysql://reader:كلمة-المرور@db.internal:3306/sales
```

**اسم القاعدة في آخر الرابط إلزامي** (`/sales` أعلاه)، وهو نفسه الذي تكتبه في حقل "اسم قاعدة البيانات" للمشروع. الاستعلامات تذكر الجداول بلا اسم قاعدة (`SELECT * FROM orders`)، فتُقرأ من قاعدة الرابط. أما الحقل فيحدد الجداول التي يعرضها المستعرض، والقاعدة الوحيدة التي يقبل الخادم أن يذكرها استعلام باسمها. بلا اسم في الرابط ترد MySQL بالخطأ 1046 (`No database selected`).

المستخدم `reader` له `SELECT` على قاعدة المشروع وحدها. أي تعديل على ملف البيئة يلزمه إعادة تشغيل الخادم.

الملف يحوي أسراراً: لا يقرؤه إلا root ومجموعة `mijhar`.

## 3. التثبيت من الملف التنفيذي (systemd)

على الخادم، والملفان `mijhar` و`deploy/mijhar.service` ومعهما ملف البيئة `mijhar.env` في المجلد الحالي:

```sh
sudo useradd --system --user-group --no-create-home --shell /usr/sbin/nologin mijhar
sudo install -m 0755 mijhar /usr/local/bin/mijhar
sudo install -d -m 0750 /etc/mijhar
sudo install -m 0640 -o root -g mijhar mijhar.env /etc/mijhar/mijhar.env
sudo install -m 0644 mijhar.service /etc/systemd/system/mijhar.service
sudo systemctl daemon-reload
sudo systemctl enable --now mijhar
```

الخادم يستمع على `127.0.0.1:8080`، وقاعدته في `/var/lib/mijhar/mijhar.db` (يُنشئ systemd المجلد). للتحقق:

```sh
curl http://127.0.0.1:8080/api/v1/health
```

والجواب `{"status":"ok"}`. السجل في `journalctl -u mijhar`.

## 4. التثبيت من Docker

من جذر المستودع:

```sh
docker build -t mijhar .
docker run -d --name mijhar --restart unless-stopped \
  -p 127.0.0.1:8080:8080 \
  -v mijhar-data:/var/lib/mijhar \
  --env-file mijhar.env \
  mijhar
```

* الصورة تضبط `BIND_ADDR=0.0.0.0:8080` داخل الحاوية و`DATABASE_PATH=/var/lib/mijhar/mijhar.db`. **احذف هذين السطرين من `mijhar.env`**، لأن `--env-file` يغلب الصورة: `BIND_ADDR=127.0.0.1:8080` فيه يجعل الخادم لا يُرى من خارج الحاوية.
* `-p 127.0.0.1:8080:8080` ينشر المنفذ على الجهاز نفسه فقط، والـreverse proxy يصل إليه هناك.
* القاعدة في الـvolume `mijhar-data`، فتبقى بعد حذف الحاوية أو تحديث الصورة.

للتحقق: `curl http://127.0.0.1:8080/api/v1/health`، والسجل في `docker logs mijhar`.

النسخ الاحتياطي والاستعادة في Docker: `docs/deploy/backup.md` قسم "في Docker".

## 5. أول مدير

لا أحد يدخل حتى يضيف المدير بريده. أضف أول مدير من سطر الأوامر، بالبريد الذي سيدخل به من مزود OIDC:

* **systemd:**
  ```sh
  sudo -u mijhar DATABASE_PATH=/var/lib/mijhar/mijhar.db /usr/local/bin/mijhar create-admin --email you@example.com
  ```
* **Docker** (والحاوية تعمل):
  ```sh
  docker exec mijhar mijhar create-admin --email you@example.com
  ```

والجواب `admin created: you@example.com`. البريد المكرر يُرفض. بقية المستخدمين يضيفهم المدير من شاشة الإدارة.

## 6. HTTPS

الـreverse proxy (nginx أو Caddy أو غيرهما) يقدّم HTTPS على `PUBLIC_URL` ويحوّل كل المسارات إلى `127.0.0.1:8080`، ويمرر الترويسة `Host` كما هي. الخادم لا يضغط الملفات، ففعّل ضغط gzip أو brotli في الـproxy لـ`text/javascript` و`text/css` و`application/json`.

## 7. أول دخول

1. افتح `PUBLIC_URL` في المتصفح. تظهر صفحة الدخول.
2. اضغط زر الدخول، وادخل عند مزود OIDC بالبريد الذي أضفته في القسم 5.
3. تعود إلى مِجهَر وقد دخلت. من شاشة الإدارة أضف المشاريع (مع متغير رابط كل منها في ملف البيئة) والمستخدمين وصلاحياتهم.

إن رفض الدخول: البريد غير مضاف أو غير نشط، أو غير مؤكَّد عند المزود (`email_verified`)، أو نطاقه خارج `ALLOWED_EMAIL_DOMAINS`.

## 8. التحديث

ابنِ الإصدار الجديد (`just release` أو `docker build`)، ثم استبدل الملف وأعد التشغيل (`sudo systemctl restart mijhar`)، أو احذف الحاوية وشغّلها من الصورة الجديدة بالأمر نفسه في القسم 4. ترحيلات القاعدة تُطبَّق عند الإقلاع. الصفحات المفتوحة تأخذ الإصدار الجديد عند تحديثها.
