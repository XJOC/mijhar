# النسخ الاحتياطي والاستعادة

`mijhar backup <path>` يكتب نسخة كاملة من قاعدة مِجهَر (ملف SQLite واحد) والخادم يعمل، بلا إيقافه.

* لا يستبدل ملفاً موجوداً، ولا ينشئ مجلداً غير موجود. الحالتان تفشلان برسالة واضحة وexit غير صفري.
* ينشئ الملف بصلاحيات `0600`، لأن فيه بريد المستخدمين وهاش الجلسات.
* يقرأ القاعدة من `DATABASE_PATH` ولا ينشئها. إن لم يجدها فشل، فلا ينسخ قاعدة فارغة بالخطأ.
* يطبع سطراً واحداً: المسار الكامل ثم الحجم بالبايت.

الأوامر أدناه تفترض التثبيت في `deploy/mijhar.service`: المستخدم `mijhar`، والقاعدة `/var/lib/mijhar/mijhar.db`، والنسخ في `/var/backups/mijhar`.

## ما ليس في النسخة
ملف البيئة `/etc/mijhar/mijhar.env` ليس في النسخة، وفيه روابط قواعد المشاريع وسر OIDC. القاعدة تحفظ اسم المتغير (`env_url_key`) لا قيمته. احفظ ملف البيئة وحده في مكان آمن بعد كل تعديل عليه، فبدونه تعود اللوحات بلا اتصال.

ومفتاح كلمات مرور القواعد ليس في النسخة أيضاً: الملف `/var/lib/mijhar/secret.key` الذي ينشئه الخادم في أول تشغيل، أو `SECRET_KEY` إن ضبطته. المفتاح لا يتغير وحده، فانسخه مرة واحدة واحفظه بعيداً عن النسخ، حتى لا تفتح نسخةٌ مسروقة وحدها أي قاعدة مشروع:
```sh
sudo install -o root -g root -m 0600 /var/lib/mijhar/secret.key /root/mijhar-secret.key
```
ثم انقله إلى مكان آمن خارج الجهاز. نسخة تُستعاد بلا مفتاحها ترجع كاملة إلا كلمات مرور القواعد المكتوبة في الشاشة: يُدخلها المدير من جديد.

النسخ على القرص نفسه لا تحمي من تلفه. انقل المجلد إلى جهاز آخر بأداتك المعتادة.

## نطاق النسخ واختبار الاستعادة

تخصّ `mijhar backup` قاعدة التطبيق وحدها. ضع خطة نسخ منفصلة لكل مصدر من مصادر العملاء، بما فيها ملفات SQLite التي يقرأها مِجهَر. شفّر وسائط النسخ واحفظ نسخة معزولة خارج الخادم. راقب نجاح النسخ اليومية وحداثتها ونبّه المسؤول عند فشلها. احفظ نسخة مقيّدة من ملف البيئة بعد كل تغيير، وأمّن المفتاح الأصلي بعيدًا عن نسخ القاعدة. إذا كان `SECRET_KEY` داخل ملف البيئة فحماية ذلك الملف تشمل المفتاح. لا تستبدل المفتاح قبل التخطيط لإعادة إدخال كلمات مرور الاتصالات. [إرشادات النسخ المعزولة](https://www.cisa.gov/sites/default/files/2025-03/StopRansomware-Guide%20508.pdf#page=5).

قبل الإطلاق ثم دوريًا حسب احتياجات الجهة، نفّذ تمرينًا في بيئة منفصلة.

1. اتفق مع مالك البيانات على أقصى فقد مقبول للبيانات ومدة التعافي. اختر نسخة مؤرخة وسجل وقت بدء التمرين.
2. اعزل البيئة عن البريد الفعلي وقواعد الإنتاج. استخدم بيانات اختبار، وامنع أي تسليم لرسائل التنبيه والتقارير قبل تشغيل النسخة المستعادة.
3. افحص سلامة القاعدة، واستعد ملف الإعدادات المناسب للبيئة والمفتاح الأصلي قبل بدء الخدمة. اتبع خطوات الاستعادة أدناه على نسخة منفصلة.
4. تحقق من دخول المدير وقراءة لوحة تجريبية عبر اتصال اختباري مشفّر. طابق آخر تغييرات الحسابات المعطّلة والمستلمين والروابط الملغاة مع ما سُجّل منذ تاريخ النسخة قبل أي عودة للخدمة.
5. سجّل مرجع النسخة وزمن الاستعادة وفترة البيانات المفقودة والنتيجة. لا ترفق محتوى العملاء أو الأسرار بالتقرير. أبقِ النسخة السابقة إلى أن يوافق المسؤول على النتيجة.

## الترقية إلى ٢٫١٢ والرجوع إلى ٢٫١١

قبل الترقية خذ النسخة بإصدار ٢٫١١، واحفظ معها المفتاح الأصلي (`secret.key` أو `SECRET_KEY`) وملف الإعدادات، كلًّا بمعزل عن النسخة. أوقف الخادم القديم قبل فتح القاعدة بإصدار ٢٫١٢. يطبّق الخادم الترحيل `030` عند بدئه، وقد يطبّقه مستورد Metabase حتى دون `--apply`.

لا تفتح القاعدة المُرقّاة بإصدار أقدم. للرجوع أوقف ٢٫١٢ واعزل الخدمة، وانقل القاعدة المُرقّاة جانبًا مع `-wal` و`-shm`، ثم استعد نسخة ما قبل الترقية ومفتاحها وإعداداتها مع ٢٫١١٫٠ باتباع [خطوات الاستعادة](#الاستعادة). ثبّت ملف ٢٫١١٫٠ التنفيذي قبل تشغيل الخدمة. في Docker احذف الحاوية بعد إيقافها (`docker rm mijhar`، وتبقى البيانات في الـvolume)، وأنشئها من الصورة `ghcr.io/xjoc/mijhar:v2.11.0` بأمر `docker create` وخيارات التشغيل نفسها، ثم انسخ القاعدة. لن تشمل الاستعادة التغييرات اللاحقة للنسخة.

## نسخة يدوية
```sh
sudo install -d -o mijhar -g mijhar -m 0700 /var/backups/mijhar
sudo -u mijhar env DATABASE_PATH=/var/lib/mijhar/mijhar.db \
  /usr/local/bin/mijhar backup /var/backups/mijhar/manual.db
```

## نسخ يومي بـsystemd timer
`/etc/systemd/system/mijhar-backup.service`:
```ini
[Unit]
Description=Mijhar database backup

[Service]
Type=oneshot
User=mijhar
Group=mijhar
Environment=DATABASE_PATH=/var/lib/mijhar/mijhar.db
ExecStart=/bin/sh -c 'exec /usr/local/bin/mijhar backup /var/backups/mijhar/mijhar-$(date +%%Y%%m%%d-%%H%%M%%S).db'
ExecStartPost=/usr/bin/find /var/backups/mijhar -name 'mijhar-*.db' -mtime +13 -delete
NoNewPrivileges=true
ProtectSystem=strict
ReadWritePaths=/var/lib/mijhar /var/backups/mijhar
ProtectHome=true
PrivateTmp=true
```

`/etc/systemd/system/mijhar-backup.timer`:
```ini
[Unit]
Description=Daily Mijhar database backup

[Timer]
OnCalendar=*-*-* 03:00:00
Persistent=true

[Install]
WantedBy=timers.target
```

```sh
sudo systemctl daemon-reload
sudo systemctl enable --now mijhar-backup.timer
sudo systemctl start mijhar-backup.service
systemctl list-timers mijhar-backup.timer
journalctl -u mijhar-backup.service -n 5
```
الأمر الثالث يأخذ نسخة الآن للتجربة.

* **الاحتفاظ:** `ExecStartPost` يحذف النسخ التي مضى عليها 14 يوماً فأكثر. لعدد آخر من الأيام، ضع مكان `13` العدد ناقص واحد.
* `ExecStartPost` لا يعمل إن فشلت نسخة اليوم، فلا تُحذف نسخة قديمة قبل أن توجد جديدة.
* `Persistent=true` يأخذ النسخة الفائتة عند الإقلاع إن كان الجهاز مطفأً وقتها.
* الخدمة لا تقرأ ملف البيئة: الأمر لا يحتاج إلا `DATABASE_PATH`، فلا تصل إليه الأسرار.

## بديل: cron
استعمل systemd timer أو cron، لا الاثنين. `/etc/cron.d/mijhar-backup` (مالكه root وصلاحياته `0644`):
```
DATABASE_PATH=/var/lib/mijhar/mijhar.db
0 3 * * * mijhar /usr/local/bin/mijhar backup /var/backups/mijhar/mijhar-$(date +\%Y\%m\%d-\%H\%M\%S).db && find /var/backups/mijhar -name 'mijhar-*.db' -mtime +13 -delete
```
علامة `%` في سطر cron تعني سطراً جديداً، لذلك تُكتب `\%`.

## الاستعادة

**قبل التشغيل في systemd أو Docker** اعزل الخدمة عن المستخدمين والبريد والمصادر الحية. لا تفتح مخزنًا رُقّي بخادم أقدم. للرجوع استخدم نسخة ما قبل الترقية مع إصدارها المتوافق.

**قبل إعادة الخدمة** أبطل الجلسات والروابط العامة وأذونات المساعد القديمة، وأعد تطبيق التعطيلات والسحوبات اللاحقة للنسخة. تحقّق من [حماية الحقول والوجهات والنطاقات](fields.md) والتقارير والتنبيهات، خصوصًا إذا سبقت النسخة التفعيل.

1. اختر النسخة:
   ```sh
   sudo ls -l /var/backups/mijhar
   ```
2. اختياري، إن كان `sqlite3` مثبتاً: افحص النسخة. الأمر يطبع `ok`:
   ```sh
   sudo sqlite3 -readonly /var/backups/mijhar/mijhar-20261207-030000.db 'PRAGMA integrity_check;'
   ```
3. أوقف الخادم:
   ```sh
   sudo systemctl stop mijhar
   ```
4. انقل القاعدة الحالية جانباً مع ملفيها `-wal` و`-shm`. الإيقاف العادي يدمجهما في القاعدة ويحذفهما، لكن توقفاً مفاجئاً (انقطاع الكهرباء أو `kill -9`) قد يتركهما وفيهما بيانات، وإن بقيا بجانب النسخة المستعادة طبّقهما SQLite عليها فتتلف:
   ```sh
   sudo install -d -o mijhar -g mijhar -m 0700 /var/lib/mijhar/old
   sudo sh -c 'mv /var/lib/mijhar/mijhar.db* /var/lib/mijhar/old/'
   ```
5. ضع النسخة مكان القاعدة بالمالك والصلاحيات الصحيحة:
   ```sh
   sudo install -o mijhar -g mijhar -m 0600 /var/backups/mijhar/mijhar-20261207-030000.db /var/lib/mijhar/mijhar.db
   ```
   على جهاز جديد ضع المفتاح بجانبها أيضاً، وإلا أنشأ الخادم مفتاحاً جديداً لا يفتح كلمات المرور المحفوظة:
   ```sh
   sudo install -o mijhar -g mijhar -m 0600 mijhar-secret.key /var/lib/mijhar/secret.key
   ```
6. شغّل الخادم، ثم تأكد أنه يرد. الخادم لا يستمع قبل أن يفتح القاعدة، والأمر الثاني يعيد المحاولة حتى يرد، وآخر ما يطبعه `{"status":"ok"}`:
   ```sh
   sudo systemctl start mijhar
   curl -sS --retry 5 --retry-connrefused http://127.0.0.1:8080/api/v1/health
   ```
7. ادخل كمدير في العزل وأكمل فحوص ما قبل إعادة الخدمة أعلاه.
8. بعد التأكد احذف القاعدة القديمة:
   ```sh
   sudo rm -r /var/lib/mijhar/old
   ```

## في Docker
الأوامر تفترض التثبيت في `install.md` القسمين 1 و2: الحاوية `mijhar`، والصورة `ghcr.io/xjoc/mijhar:latest` (أو `mijhar` إن بنيتها من المصدر، فضعها مكانها)، والقاعدة ومفتاحها في الـvolume `mijhar-data`. تعمل من أي مجلد على الجهاز المضيف، والنسخة تُحفظ فيه.

### المفتاح، مرة واحدة
```sh
docker cp mijhar:/var/lib/mijhar/secret.key ./mijhar-secret.key
```
احفظ `mijhar-secret.key` بعيداً عن نسخ القاعدة (السبب في "ما ليس في النسخة" أعلاه). من ضبط `SECRET_KEY` في ملف البيئة يحفظ قيمته بدلاً منه.

### نسخة
والحاوية تعمل:
```sh
docker exec mijhar mijhar backup /var/lib/mijhar/manual.db
docker cp mijhar:/var/lib/mijhar/manual.db ./mijhar-manual.db
docker exec mijhar rm /var/lib/mijhar/manual.db
```
* الأول يكتب النسخة داخل الـvolume، فهو المجلد الوحيد الذي يكتب فيه مستخدم الحاوية. يطبع المسار والحجم.
* الثاني ينقلها إلى المجلد الحالي على المضيف بصلاحيات `0600`.
* الثالث يحذفها من الـvolume، فلا تبقى نسخ على قرص القاعدة نفسه، ولا يرفض الأمر الأول النسخة التالية لأن الملف موجود.

### الاستعادة
طبّق [شروط العزل والإبطال](#الاستعادة) قبل التشغيل وإعادة الخدمة.

1. أوقف الحاوية:
   ```sh
   docker stop mijhar
   ```
2. انسخ النسخة إلى الـvolume. `docker cp` يعمل والحاوية متوقفة:
   ```sh
   docker cp ./mijhar-manual.db mijhar:/var/lib/mijhar/restore.db
   ```
3. انقل القاعدة الحالية مع `-wal` و`-shm` إلى `old/`، وضع النسخة مكانها بمالكها وصلاحياتها، بحاوية مؤقتة من الصورة نفسها (السبب في الخطوة 4 من استعادة systemd أعلاه):
   ```sh
   docker run --rm --user root -v mijhar-data:/var/lib/mijhar --entrypoint sh ghcr.io/xjoc/mijhar:latest -c \
     'install -d -o mijhar -g mijhar -m 0700 old && mv mijhar.db* old/ && mv restore.db mijhar.db && chown mijhar:mijhar mijhar.db && chmod 0600 mijhar.db'
   ```
   في volume جديد (جهاز آخر مثلاً) ضع المفتاح أيضاً، وإلا بقي المفتاح الذي أنشأه الخادم الجديد ولا يفتح كلمات المرور المحفوظة:
   ```sh
   docker cp ./mijhar-secret.key mijhar:/var/lib/mijhar/secret.key
   docker run --rm --user root -v mijhar-data:/var/lib/mijhar --entrypoint sh ghcr.io/xjoc/mijhar:latest -c \
     'chown mijhar:mijhar secret.key && chmod 0600 secret.key'
   ```
4. شغّل الحاوية وتأكد أنها ترد. آخر ما يطبعه الأمر الثاني `{"status":"ok"}`:
   ```sh
   docker start mijhar
   curl -sS --retry 5 --retry-connrefused http://127.0.0.1:8080/api/v1/health
   ```
5. ادخل كمدير في العزل وأكمل فحوص ما قبل إعادة الخدمة. بعد اعتماد النتيجة احذف القاعدة القديمة:
   ```sh
   docker run --rm --user root -v mijhar-data:/var/lib/mijhar --entrypoint rm ghcr.io/xjoc/mijhar:latest -r /var/lib/mijhar/old
   ```
