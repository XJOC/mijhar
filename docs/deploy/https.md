# HTTPS خلف reverse proxy

مِجهَر يتكلم HTTP فقط، ويستمع افتراضياً على `127.0.0.1:8080`. الشهادة وHTTPS عند reverse proxy على الجهاز نفسه: Caddy أو nginx. الأمثلة بالنطاق `bi.example.com`، فضع نطاقك مكانه.

## ما يلزم مِجهَر
في `/etc/mijhar/mijhar.env`:
```sh
PUBLIC_URL=https://bi.example.com
```
ثم:
```sh
sudo systemctl restart mijhar
```

* `PUBLIC_URL` هو الرابط الذي يفتحه المستخدم في المتصفح: `https`، والنطاق نفسه، وبلا مسار.
* **الكوكي `Secure`:** المتصفح لا يحفظ كوكي الجلسة ولا يرسلها إلا عبر HTTPS. فالموقع عبر `http://` يعيد المستخدم إلى صفحة الدخول بعد كل دخول.
* **فحص `Origin`:** كل طلب يغيّر شيئاً يُرفض بـ`403` إن لم يطابق `Origin` المتصفح `PUBLIC_URL` في المخطط والنطاق والمنفذ. فنطاق ثانٍ (مثل `www.`) أو `http://` لا يحفظ فيه شيء، ولذلك يحوّلهما الـproxy إلى الرابط الرسمي.
* **رابط العودة من OIDC** يُبنى من `PUBLIC_URL`. سجّله عند المزود: `https://bi.example.com/api/v1/auth/oidc/callback`.
* لا يحتاج الـproxy ترويسات خاصة: مِجهَر لا يقرأ `X-Forwarded-*`.

## النقل وسجل الوصول

اعتمد شهادة موثوقة على اسم الموقع الرسمي وتابع تجديدها. فضّل TLS 1.3 واسمح بـTLS 1.2 عند الحاجة للتوافق. تخص هذه الشهادة اتصال المتصفح بالوكيل. تحقّق أيضًا من تشفير الاتصالات البعيدة بالقواعد والبريد كما في [دليل التثبيت](install.md#3-settings-file).

احفظ حالة الاستجابة وزمنها بما يكفي للتشغيل. استبعد عناوين الطلب الكاملة ومسارات روابط المشاركة ومعاملات العودة من Google والكوكيز وترويسات التفويض وأجسام الطلبات والردود. طبّق السياسة على الوكيل وسجل الأخطاء وأدوات المراقبة وموازن الحمل. افحص عيّنة ببيانات مصطنعة وقيّد قراءة السجلات وحدّد موعد حذفها. حذف سجل الاستعلامات في التطبيق بعد 90 يومًا لا ينظف مخازن السجلات الأخرى. [مرجع حماية السجلات](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html).

## Caddy
`/etc/caddy/Caddyfile`:
```
bi.example.com {
	encode zstd gzip
	reverse_proxy 127.0.0.1:8080
}
```
```sh
sudo systemctl reload caddy
```
Caddy يجلب الشهادة ويجددها وحده، ويحوّل `http://` إلى `https://`. يلزمه أن يشير النطاق إلى الخادم، وأن يكون المنفذان 80 و443 مفتوحين.

## nginx

يُدرج المثال من داخل سياق `http` في nginx. عرّف [تنسيق سجل الوصول](https://nginx.org/en/docs/http/ngx_http_log_module.html) مرة واحدة قبل كتل الخادم. إذا كانت الجهة تجمع السجلات مركزيًا، اضبط وجهة التجميع لتستخدم الحقول المحددة نفسها.
`/etc/nginx/sites-available/mijhar`:
```nginx
log_format mijhar_minimal '$time_iso8601 $request_method $status $request_time';

server {
    listen 80;
    access_log /var/log/nginx/mijhar-access.log mijhar_minimal;
    server_name bi.example.com;
    return 301 https://bi.example.com$request_uri;
}

server {
    listen 443 ssl;
    access_log /var/log/nginx/mijhar-access.log mijhar_minimal;
    http2 on;
    server_name bi.example.com;

    ssl_certificate     /etc/letsencrypt/live/bi.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/bi.example.com/privkey.pem;

    gzip on;
    gzip_types application/json text/csv;
    gzip_min_length 1024;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
    }
}
```
```sh
sudo ln -s /etc/nginx/sites-available/mijhar /etc/nginx/sites-enabled/mijhar
sudo nginx -t
sudo systemctl reload nginx
```
الشهادة من مصدرك (مثل certbot). ضع مساري ملفيها في `ssl_certificate` و`ssl_certificate_key`.

## ضغط البيانات

مِجهَر يرسل ملفات JavaScript وCSS مضغوطة، ويرسل البيانات (JSON وCSV) بلا ضغط. السطر `encode` في Caddy وأسطر `gzip` في nginx تضغطها عند الوكيل، فتصل البطاقات والجداول الكبيرة أسرع على الشبكات البطيئة. الملفات المضغوطة أصلًا تمر كما هي.

## المنفذ الداخلي لا يُفتح للخارج
* **على الجهاز مباشرة:** اترك `BIND_ADDR` على الافتراضي `127.0.0.1:8080`. للتحقق، هذا الأمر يجب أن يعرض `127.0.0.1:8080` لا `0.0.0.0:8080`:
  ```sh
  ss -ltn 'sport = :8080'
  ```
* **في Docker:** الصورة تستمع على `0.0.0.0:8080` داخل الحاوية، فانشر المنفذ على loopback وحده: `-p 127.0.0.1:8080:8080`. الصيغة `-p 8080:8080` تفتحه على كل الواجهات، وقواعد Docker تتجاوز جدار الحماية مثل `ufw`.
* **جدار الحماية:** المنفذان 80 و443 فقط.

## التحقق
```sh
curl -sS -w '\n' https://bi.example.com/api/v1/health
curl -sS -o /dev/null -w '%{http_code}\n' -X POST -H 'Origin: https://other.example.com' https://bi.example.com/api/v1/auth/logout
```
الأول يطبع `{"status":"ok"}`، والثاني `403`.
