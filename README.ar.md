<div align="center">

<img src="docs/assets/logo.svg" width="110" alt="شعار مِجهَر" />

# مِجهَر

**بديل Metabase المفتوح المصدر: يجهز في 6 ثوانٍ، ويستقر تحت 50 MB**

لوحات وأسئلة وتنبيهات لقواعد MySQL وMariaDB وPostgreSQL وSQLite، في ملف واحد لا يكتب في بياناتك أبداً.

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

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dashboard-dark.png" />
  <img src="docs/assets/dashboard-light.png" width="900" alt="لوحة في مِجهَر فيها مؤشرات ورسم خطي وأعمدة" />
</picture>

</div>

## مِجهَر مقابل Metabase

**يجهز أسرع بـ38 مرة، وبذاكرة أقل بـ34 مرة، وصورته أصغر بـ38 مرة. ولا يكتب في بياناتك أبداً.**

| | **مِجهَر** | Metabase |
| --- | --- | --- |
| ⚡ جاهز بعد التشغيل | **6 ثوانٍ** | 227 ثانية |
| 🧠 الذاكرة | **47 MB** بعد حمل كامل ودقيقة هدوء | 1.6 GB وهو فارغ بلا لوحات |
| 📦 صورة Docker | **51 MB** | 1.94 GB |
| 🔒 الكتابة في قواعدك | **مستحيلة**: جلسة للقراءة فقط، وفحص لكل استعلام قبل تنفيذه | ممكنة متى سمح بها مستخدم القاعدة |
| 🧩 ما تشغّله | **ملف واحد**، وبياناته ملف SQLite واحد | تطبيق Java، ويُنصح بقاعدة مستقلة لبياناته |
| 🌍 العربية | **من الأساس، من اليمين لليسار**، بالأرقام والتواريخ العربية ورمز الريال | ترجمة |
| 👥 الصلاحيات | **دور واحد لكل شخص**، فيه كل صلاحياته | مجموعات متداخلة على المجموعات والبيانات |
| 🔁 القادم من Metabase | **أمر واحد** ينقل اللوحات والأسئلة والفلاتر والتنبيهات | — |
| ⚖️ الرخصة | **MIT**: كل المميزات مجانية | AGPL، وبعض المميزات مدفوعة |

**كل ما تستعمله يومياً موجود:** اللوحات والفلاتر، ومنشئ أسئلة بلا SQL، وSQL، والأسئلة المحفوظة، والتنبيهات والتقارير المجدولة بالبريد، والرابط العام، وتصدير Excel وPDF، وبحث ⌘K، والمجلدات، والمهملات، والدخول بـGoogle.

**في الطريق:** الجدول المحوري، ورسوم Sankey والشلال والخريطة، ومنشئ الأسئلة على PostgreSQL وSQLite، وقواعد BigQuery وSnowflake وSQL Server، والتنبيه عبر Slack.

<sub>زمن الجاهزية والذاكرة وهو فارغ وحجم الصورة قيست على جهاز Mac واحد بمعالج Apple داخل Docker في 2026-12-10، بأحدث صورة لكل منهما وإعداداتها الافتراضية. ذاكرة مِجهَر بعد الحمل الكامل من [ثلاث تجارب على Linux](docs/reports/perf-linux.md)، وMetabase قيس وهو فارغ.</sub>

## ماذا فيه

<table>
<tr>
<td width="50%" valign="top">

### 📊 لوحاتك كما تريد
اكتب SQL أو ابنِ بلا SQL. نحو اثني عشر نوع رسم، وتبويبات، وبطاقات نص، وبطاقات تسحبها وتغيّر حجمها. ولوحة واحدة تجمع أكثر من قاعدة.

</td>
<td width="50%" valign="top">

### 🔁 قوالب Metabase
صيغة `{{متغير}}` و`[[كتلة اختيارية]]` نفسها، فينتقل SQL كما هو. [تعرّف على ما يمكنك نقله](#النقل-من-metabase).

</td>
</tr>
<tr>
<td valign="top">

### 🔔 تنبيهات وتقارير ومشاركة
تنبيه بالبريد حين يتجاوز رقم حداً، وتقارير مجدولة، ورابط عام، وتصدير Excel وPDF وCSV.

</td>
<td valign="top">

### 🛡️ حدود لكل استعلام
عدد الصفوف، والحجم، والمهلة، وعدد الاستعلامات المتزامنة. لوحة واحدة لا توقف الخادم.

</td>
</tr>
<tr>
<td valign="top">

### 🧰 للمدير
بحث ⌘K، وسجل استعلامات يبرز البطيء والفاشل، ومهملات تسترجع منها، واسم مؤسستك وشعارها ولونها.

</td>
<td valign="top">

### 🏠 على خادمك
كل جهة تشغّل نسختها. لا خدمة سحابية ولا بيانات تخرج من عندك. يعمل على الجوال، بالوضعين الفاتح والداكن.

</td>
</tr>
</table>

<div align="center">
<img src="docs/assets/mobile-dark.png" width="260" alt="اللوحة على الجوال بالوضع الداكن" />
&nbsp;&nbsp;
<img src="docs/assets/mobile-light.png" width="260" alt="اللوحة على الجوال بالوضع الفاتح" />
</div>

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

## النقل من Metabase

شغّل [`mijhar import-metabase --url <metabase-url>`](docs/deploy/metabase.md) أولاً من دون `--apply` لمعاينة الأسئلة واللوحات والفلاتر التي يمكن نقلها.

- **الربط التلقائي** يقتصر على القواعد التي يعرّفها Metabase باسم `mysql` وتتوفّر لها بيانات اتصال صالحة. يعيد مِجهَر استخدام اتصال يطابق عنوان الخادم والمنفذ واسم القاعدة. إن لم يجد تطابقاً، ينشئ اتصالاً بلا كلمة مرور عند استخدام `--apply`.
- **الربط اليدوي** مطلوب لقواعد PostgreSQL وSQLite وللقواعد التي تنقصها بيانات الاتصال أو تكون بياناتها غير صالحة. استخدم `--map 2=shop` لربط القاعدة رقم `2` في Metabase باتصال موجود في مِجهَر معرّفه `shop`.
- **لهجة SQL** لا تتغيّر مع `--map`، فهو يحدّد الاتصال فقط. تفحص الأداة الاستعلامات بلهجة MySQL وتحوّل الأسئلة المدعومة التي بُنيت بالواجهة إلى SQL يناسب MySQL وMariaDB.

## خارطة الطريق

<div align="center">
<a href="#خارطة-الطريق"><img src="docs/assets/progress-ar.svg" width="720" alt="الإصدار الأول 100%، وميزات Metabase المتوفرة 89%، وقواعد البيانات 67%، والتثبيت بأمر واحد واللغات 100%. بقية الإصدار الثاني 100%." /></a>
<br />
<em>لقطة من خارطة الطريق حُدّثت في 2026-12-10، قبل إضافة دعم قراءة ملفات SQLite.</em>
</div>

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
- [ ] أنواع نادرة: Sankey، والشلال، والخريطة، والجدول المحوري (الجدول المحوري قيد العمل للإصدار 2.4)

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
