<div align="center">

<img src="docs/assets/logo.svg" width="110" alt="شعار مِجهَر" />

# مِجهَر

**بديل خفيف ومفتوح المصدر لـMetabase**

لوحات SQL للقراءة فقط ومستعرض جداول لقواعد MySQL وMariaDB، في ملف تنفيذي واحد.

[![الإصدار](https://img.shields.io/github/v/release/XJOC/mijhar?style=flat-square&color=4cb5d5&label=الإصدار)](https://github.com/XJOC/mijhar/releases)
[![الرخصة](https://img.shields.io/badge/الرخصة-MIT-4cb5d5?style=flat-square)](LICENSE)
![Rust](https://img.shields.io/badge/Rust-000000?style=flat-square&logo=rust&logoColor=white)
![React](https://img.shields.io/badge/React-20232a?style=flat-square&logo=react&logoColor=61dafb)
![MySQL](https://img.shields.io/badge/MySQL-4479a1?style=flat-square&logo=mysql&logoColor=white)
![MariaDB](https://img.shields.io/badge/MariaDB-003545?style=flat-square&logo=mariadb&logoColor=white)

[English](README.en.md) · [التثبيت](docs/deploy/install.md) · [النقل من Metabase](docs/deploy/metabase.md) · [الإصدارات](https://github.com/XJOC/mijhar/releases)

<br />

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
ملف تنفيذي واحد يقدّم الواجهة والـAPI، وبياناته ملف SQLite واحد. الذاكرة أقل من 50 MB بعد الحمل.

</td>
<td width="50%" valign="top">

### 🔒 قراءة فقط
مستخدم قراءة لكل مشروع، وجلسة للقراءة فقط، وفحص لكل استعلام قبل تنفيذه. لا يكتب في قواعدك أبداً.

</td>
</tr>
<tr>
<td valign="top">

### 🔁 استعلامات Metabase تعمل كما هي
صيغة `{{متغير}}` و`[[كتلة اختيارية]]` نفسها، وأداة تنقل الأسئلة واللوحات والفلاتر.

</td>
<td valign="top">

### 🧭 عربي أولاً
الواجهة من اليمين إلى اليسار من أول سطر، بأرقام وتواريخ عربية ورمز الريال.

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

## ماذا فيه

- لوحات من بطاقات SQL: مؤشر، وخطي، وأعمدة، ومساحة، ودائري، وجدول.
- فلاتر اللوحة محفوظة في الرابط، فتُشارَك اللوحة مفلترة.
- لوحة واحدة تجمع بطاقات من أكثر من قاعدة.
- مستعرض جداول: فرز، وبحث في عمود، وقفز عبر العلاقات، وتصدير CSV يفتحه Excel.
- دخول بـGoogle أو أي مزوّد OpenID Connect، ونوعان من المستخدمين (مدير ومشاهد) بصلاحيات لكل مشروع ومجلد.
- وضع داكن وفاتح، وواجهة تعمل على الجوال.

<div align="center">
<img src="docs/assets/mobile-dark.png" width="260" alt="اللوحة على الجوال بالوضع الداكن" />
&nbsp;&nbsp;
<img src="docs/assets/mobile-light.png" width="260" alt="اللوحة على الجوال بالوضع الفاتح" />
</div>

## البدء السريع

```sh
git clone https://github.com/XJOC/mijhar.git
cd mijhar
just release        # يبني target/release/mijhar
```

ثم اتبع [دليل التثبيت](docs/deploy/install.md) لملف الإعدادات وأول مدير وHTTPS. وللنقل من Metabase: [docs/deploy/metabase.md](docs/deploy/metabase.md).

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
