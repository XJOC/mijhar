<div align="center">

<img src="docs/assets/logo.svg" width="110" alt="شعار مِجهَر" />

# مِجهَر

**بديل خفيف ومفتوح المصدر لـMetabase**

لوحات SQL للقراءة فقط ومستعرض جداول لقواعد MySQL وMariaDB وPostgreSQL وSQLite، في ملف تنفيذي واحد.

[![الإصدار](https://img.shields.io/github/v/release/XJOC/mijhar?style=flat-square&color=4cb5d5&label=الإصدار)](https://github.com/XJOC/mijhar/releases)
[![الرخصة](https://img.shields.io/badge/الرخصة-MIT-4cb5d5?style=flat-square)](LICENSE)
![Rust](https://img.shields.io/badge/Rust-000000?style=flat-square&logo=rust&logoColor=white)
![React](https://img.shields.io/badge/React-20232a?style=flat-square&logo=react&logoColor=61dafb)
![MySQL](https://img.shields.io/badge/MySQL-4479a1?style=flat-square&logo=mysql&logoColor=white)
![MariaDB](https://img.shields.io/badge/MariaDB-003545?style=flat-square&logo=mariadb&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=flat-square&logo=postgresql&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-003B57?style=flat-square&logo=sqlite&logoColor=white)

[English](README.md) · [التثبيت](docs/deploy/install.md) · [النقل من Metabase](docs/deploy/metabase.md) · [الإصدارات](https://github.com/XJOC/mijhar/releases)

<br />

<a href="#خارطة-الطريق"><img src="docs/assets/progress-ar.svg" width="720" alt="الإصدار الأول 100%، وميزات Metabase المتوفرة 89%، وقواعد البيانات 67%، والتثبيت بأمر واحد واللغات 100%. بقية الإصدار الثاني 100%." /></a>
<br />
<em>لقطة من خارطة الطريق حُدّثت في 2026-12-10، قبل إضافة دعم قراءة ملفات SQLite.</em>

<br /><br />

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dashboard-dark.png" />
  <img src="docs/assets/dashboard-light.png" width="900" alt="لوحة في مِجهَر فيها مؤشرات ورسم خطي وأعمدة" />
</picture>

</div>

## لماذا مِجهَر

<table>
<tr>
<td width="50%" valign="top">

### ⚡ خفيف
ملف تنفيذي واحد يقدّم الواجهة والـAPI، وبياناته ملف SQLite واحد. في [ثلاث تجارب على Linux arm64](docs/reports/perf-linux.md)، استهلك مِجهَر بين 46.4 و47.6 ميجابايت بعد دقيقة هدوء عقب حمل متنوع. بلغت أعلى ذروة 90.4 ميجابايت، وحجم صورة Docker المحلية 51 ميجابايت.

</td>
<td width="50%" valign="top">

### 🔒 قراءة فقط
مستخدم قراءة لكل مشروع، وجلسة للقراءة فقط، وفحص لكل استعلام قبل تنفيذه. لا يكتب في قواعدك أبداً.

</td>
</tr>
<tr>
<td valign="top">

### 🔁 قوالب Metabase
استخدم صيغة `{{متغير}}` و`[[كتلة اختيارية]]` نفسها. [تعرّف على ما يمكنك نقله](#النقل-من-metabase).

</td>
<td valign="top">

### 🧭 عربي أولاً
بدّل بين العربية من اليمين إلى اليسار والإنجليزية من اليسار إلى اليمين. تدعم الواجهة العربية الأرقام والتواريخ العربية ورمز الريال.

</td>
</tr>
<tr>
<td valign="top">

### 🛡️ حدود لكل استعلام
عدد الصفوف، والحجم، والمهلة، وعدد الاستعلامات المتزامنة. لوحة واحدة لا توقف الخادم.

</td>
<td valign="top">

### 🏠 على خادمك
كل جهة تشغّل نسختها. لا خدمة سحابية ولا بيانات تخرج من عندك.

</td>
</tr>
</table>

## النقل من Metabase

شغّل [`mijhar import-metabase --url <metabase-url>`](docs/deploy/metabase.md) أولاً من دون `--apply` لمعاينة الأسئلة واللوحات والفلاتر التي يمكن نقلها.

- **الربط التلقائي** يقتصر على القواعد التي يعرّفها Metabase باسم `mysql` وتتوفّر لها بيانات اتصال صالحة. يعيد مِجهَر استخدام اتصال يطابق عنوان الخادم والمنفذ واسم القاعدة. إن لم يجد تطابقاً، ينشئ اتصالاً بلا كلمة مرور عند استخدام `--apply`.
- **الربط اليدوي** مطلوب لقواعد PostgreSQL وSQLite وللقواعد التي تنقصها بيانات الاتصال أو تكون بياناتها غير صالحة. استخدم `--map 2=shop` لربط القاعدة رقم `2` في Metabase باتصال موجود في مِجهَر معرّفه `shop`.
- **لهجة SQL** لا تتغيّر مع `--map`، فهو يحدّد الاتصال فقط. تفحص الأداة الاستعلامات بلهجة MySQL وتحوّل الأسئلة المدعومة التي بُنيت بالواجهة إلى SQL يناسب MySQL وMariaDB.

## مِجهَر مقابل Metabase

قسناهما على الجهاز نفسه (Mac بمعالج Apple، داخل Docker، 2026-12-10)، بعد التشغيل مباشرة وبلا لوحات:

| | مِجهَر 2.3 | Metabase (أحدث صورة) |
| --- | --- | --- |
| جاهز للاستعمال بعد | 6 ثوانٍ | 227 ثانية |
| الذاكرة بعد دقيقة من التشغيل | 3 MB | 1.6 GB |
| الذاكرة بعد الحمل والهدوء (Linux) | 46 إلى 48 MB | تزيد مع الاستعمال |
| حجم صورة Docker | 51 MB | 1.94 GB |

أرقام Metabase من تشغيل واحد بإعداداته الافتراضية، وتختلف بحسب الجهاز والبيانات. الحمل في مِجهَر من سكربت القياس في المستودع (`just mem`).

### ما الذي يختلف

| | مِجهَر | Metabase |
| --- | --- | --- |
| الكتابة في قواعدك | ممنوعة دائماً: جلسة للقراءة فقط، وفحص لكل استعلام قبل تنفيذه | مسموحة إن سمح بها مستخدم القاعدة |
| التشغيل | ملف تنفيذي واحد، وبياناته ملف SQLite واحد | تطبيق Java، ويُنصح بقاعدة PostgreSQL أو MySQL مستقلة لبياناته |
| العربية | من الأساس، وكل شاشة من اليمين لليسار | ترجمة للواجهة |
| الصلاحيات | دور واحد لكل شخص، فيه كل صلاحياته | مجموعات، وصلاحيات على المجموعات والبيانات |
| الرخصة | MIT | AGPL للنسخة المجانية، وبعض المميزات مدفوعة |
| النقل | أمر واحد ينقل اللوحات والأسئلة والتنبيهات من Metabase | — |

**في الاثنين:** لوحات وفلاتر، ومنشئ أسئلة بلا SQL، وكتابة SQL، وأسئلة محفوظة، وتنبيهات وتقارير مجدولة بالبريد، ورابط عام، وتصدير Excel وPDF، وبحث، ومجلدات، ودخول بـGoogle.

**في Metabase وليس في مِجهَر بعد:**
- قواعد كثيرة غير MySQL وMariaDB وPostgreSQL وSQLite، مثل BigQuery وSnowflake وSQL Server.
- رسوم نادرة: Sankey، والشلال، والخريطة، والجدول المحوري.
- منشئ الأسئلة على غير MySQL وMariaDB.
- التنبيه عبر Slack، والتضمين داخل موقع آخر، والنماذج والمقاييس، وX-rays.

## ماذا فيه

- لوحات من بطاقات SQL: مؤشر، وخطي، وأعمدة، ومساحة، ودائري، وجدول.
- فلاتر اللوحة محفوظة في الرابط، فتُشارَك اللوحة مفلترة.
- لوحة واحدة تجمع بطاقات من أكثر من قاعدة.
- مستعرض جداول: فرز، وبحث في عمود، وقفز عبر العلاقات، وتصدير CSV يفتحه Excel.
- دخول بـGoogle أو أي مزوّد OpenID Connect، ودور واحد لكل شخص فيه صلاحياته على المجلدات والقواعد.
- وضع داكن وفاتح، وواجهة تعمل على الجوال.

<div align="center">
<img src="docs/assets/mobile-dark.png" width="260" alt="اللوحة على الجوال بالوضع الداكن" />
&nbsp;&nbsp;
<img src="docs/assets/mobile-light.png" width="260" alt="اللوحة على الجوال بالوضع الفاتح" />
</div>

## خارطة الطريق

تعكس النسب في الرسم أعلاه عدد البنود المكتملة وقت إعداد الرسم. يشرح [دليل التثبيت](docs/deploy/install.md) كيفية الاتصال بقواعد البيانات التي يدعمها مِجهَر اليوم.

<details>
<summary><b>مطابقة Metabase بنداً بنداً</b> (8 من 9)</summary>

<br />

- [x] تبويبات اللوحة، وبطاقات النص والعناوين
- [x] خمسة أنواع رسم جديدة: أعمدة أفقية، ومركّب، وقمع، وعدّاد، وشريط تقدم، والرقم مع المقارنة
- [x] قائمة قيم الفلتر من القاعدة
- [x] نقل الأسئلة المبنية بالواجهة: 70 من 81 في نقل حقيقي من Metabase صارت بطاقات SQL
- [x] منشئ أسئلة بلا SQL داخل مِجهَر
- [x] النقر على الرسم يفلتر اللوحة أو يفتح التفاصيل
- [x] تنبيه حين يتجاوز رقم حداً
- [x] تصدير Excel وPDF، ورابط مشاركة عام للوحة
- [ ] أنواع نادرة: Sankey، والشلال، والخريطة، والجدول المحوري

</details>

<details>
<summary><b>بقية الإصدار الثاني</b></summary>

<br />

- [x] تثبيت بأمر واحد: صورة Docker وملف تنفيذي جاهز مع كل إصدار
- [x] إعداد أول مرة من المتصفح، ودخول بكلمة مرور
- [x] إضافة قاعدة المشروع من الشاشة
- [x] الواجهة بالإنجليزية، ولغات يضيفها المجتمع
- [x] سحب البطاقات وتغيير حجمها على اللوحة
- [x] هوية المؤسسة: الاسم والشعار واللون
- [x] التقارير المجدولة، وسجل الاستعلامات
- [x] بحث ⌘K، وزر "جديد"، وفلتر فترة جاهز

</details>

## البدء السريع

يلزمك [Docker Desktop](https://www.docker.com/products/docker-desktop/) ومتصفح. يستخدم المثال MySQL أو MariaDB. للاتصال بـ[PostgreSQL](docs/deploy/install.md#3-settings-file) أو [SQLite](docs/deploy/install.md#11-sqlite-databases)، ضع رابط الاتصال في متغير بيئة وأدخل اسم المتغير في مِجهَر.

1. شغّل هذا الأمر الواحد في الطرفية (Terminal):

   ```sh
   docker run -d --name mijhar --restart unless-stopped -p 127.0.0.1:8080:8080 -v mijhar-data:/var/lib/mijhar ghcr.io/xjoc/mijhar:latest
   ```

2. افتح <http://localhost:8080> في المتصفح. اكتب العنوان كما هو تماماً، فمِجهَر يرفض التعديلات من أي عنوان آخر ولو كان `127.0.0.1`.
3. صفحة الإعداد تطلب بريدك واسمك وكلمة مرور من 10 أحرف على الأقل. هذا الحساب هو المدير.
4. أضف قاعدتك من <http://localhost:8080/settings/databases> (**الإعدادات** ثم **اتصالات قواعد البيانات**): اضغط **إضافة قاعدة**، واملأ العنوان والمنفذ والمستخدم وكلمة المرور واسم القاعدة، ثم احفظ. زر **اختبار الاتصال** يتأكد منها.

> **قاعدة على الجهاز نفسه:** اكتب في العنوان `host.docker.internal` لا `localhost`، لأن `localhost` داخل Docker هو مِجهَر نفسه.

بعدها ابنِ لوحاتك. كل ما يحفظه مِجهَر في الـvolume المسمى `mijhar-data`، ومعه المفتاح الذي يشفّر كلمات مرور قواعدك، فيبقى بعد إعادة التشغيل والتحديث. العنوان يفتح من هذا الجهاز وحده، ولمشاركة مِجهَر مع زملائك شغّله على خادم: [دليل التثبيت](docs/deploy/install.md) (بالإنجليزية) يشرح ذلك، والملف التنفيذي مع systemd، والبناء من المصدر، والنسخ الاحتياطي. وللنقل من Metabase: [docs/deploy/metabase.md](docs/deploy/metabase.md).

<details>
<summary><b>للمطورين</b></summary>

<br />

```sh
just check        # بوابة الجودة كاملة
just test-db      # اختبارات المحرك على MySQL وMariaDB حقيقيين (يلزم Docker)
just dev-server   # الخادم
just dev-web      # الواجهة
just mem          # فحص الذاكرة
```

الخطة في [PROJECT_PLAN.md](PROJECT_PLAN.md)، وقواعد الكتابة في [AGENTS.md](AGENTS.md)، وتقدّم البناء في [docs/progress.md](docs/progress.md).

</details>

## الرخصة

[MIT](LICENSE)
