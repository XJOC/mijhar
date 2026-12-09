# تقرير إغلاق: alert-fields

المسار: `track/alert-fields`. الهدف (الخطة 2.29): رد التنبيه يحمل `card_title` و`dashboard_id` و`filter_labels` للقراءة، فلا تطلب قائمة التنبيهات كل لوحة لتعرف اسم البطاقة ومكانها. لا ترحيل، ولا مكتبة جديدة، ولا تغيير في العقد.

## ما تغيّر، ملفاً ملفاً

### المخزن (`bi-store`)
* `src/repos/alerts/mod.rs`: `Alert` يحمل `card_title` و`dashboard_id` و`dashboard_filters`، و`get` و`list` يقرآنها بـjoin واحد على `widgets` و`dashboards`.
* `src/repos/alerts/recipients.rs` (جديد): المستلمون و`leave` نُقلوا من `mod.rs` بلا تغيير، لأنه تجاوز حد 350 سطراً.
* `tests/alerts.rs`: اختبار أن القائمة والتنبيه الواحد يعيدان عنوان البطاقة الحالي ولوحتها وفلاترها.

### الخادم (`bi-server`)
* `src/routes/admin/alerts/body.rs`: الحقول الثلاثة في كل رد تنبيه. `filter_labels` للفلاتر المضبوطة وحدها (قيمة فارغة لا تُحسب)، ومفاتيحها بترتيب فلاتر اللوحة كما في الرسالة.
* `src/routes/admin/alerts/tests/fields.rs` (جديد): الحقول في `POST` و`GET` والقائمة و`PUT` و`check`، ورفض كل حقل منها في جسم `POST` و`PUT` و`preview` و`test` بـ422.
* `src/routes/admin/alerts/tests/mod.rs`: تسجيل الملف الجديد.

### الواجهة (`frontend/src`)
* `api/mailTypes.ts`: الحقول الثلاثة في `Alert`.
* `features/admin/alerts/AlertsPage.tsx`: المكان من شجرة العمل و`dashboard_id`، بلا `useCardIndex`.
* `features/admin/alerts/AlertTable.tsx`: سطر المجلد واللوحة بمعرّف اللوحة.
* `features/admin/alerts/AlertInspector.tsx`: الجملة والوسوم من حقول التنبيه نفسه.
* `features/admin/alerts/ProblemBlock.tsx`: «فتح البطاقة» من التنبيه، و«اختبار اتصال المشروع» يقرأ لوحة التنبيه وحدها عند الضغط (بـ`?peek=1`)، لأن مشروع البطاقة ليس في الرد وقد يختلف عن مشروع لوحتها.
* `features/admin/alerts/alertSentence.ts`: `savedFilterWords` تصوغ الفلاتر من الأسماء المعروضة. القيمة النسبية تدل على أنها تاريخ.
* `features/admin/alerts/alertView.ts`: `sentenceOf` تأخذ التنبيه وحده.
* `features/admin/alerts/cardIndex.ts`: `placesByDashboard`، وتعليقات صُححت (المحرر وحده يقرأ اللوحات الآن).
* `features/admin/alerts/AlertsPage.test.tsx` (جديد): فتح القائمة لا يطلب أي لوحة، ولو كان أول تنبيه فاشلاً ولوحة التفاصيل مفتوحة عليه.
* `features/admin/alerts/` الاختبارات: `AlertTable.test.tsx` و`ProblemBlock.test.ts` و`alertSentence.test.ts` و`alertView.test.ts` باختبارات جديدة، و`alertDraft.test.ts` و`alertOrder.test.ts` بالحقول الجديدة في بياناتها.

## الأداء
* القائمة: استعلام SQLite واحد للتنبيهات وبطاقاتها ولوحاتها. استعلامات المستلمين كما كانت (واحد لكل تنبيه).
* المتصفح: صفر طلب `GET /dashboards/:id` عند فتح القائمة. الاختبار يقرأ كل مفاتيح الاستعلام التي طلبتها الشاشة، وقد فشل قبل التغيير بالمفتاح `['dashboards', 100]`.

## نتائج الفحوص (البند د)

كلها على الشجرة بعد `git merge main`.

| الفحص | النتيجة |
| --- | --- |
| `just check` (check-rules وfmt وclippy `-D warnings` واختبارات Rust وtypecheck وlint واختبارات الواجهة وbuild) | نجح: 1336 اختبار Rust، و1544 اختبار واجهة (193 ملفاً) |
| `scripts/test-db.sh -- alerts` (بالمنافذ 33561 إلى 33563) | نجح: 68 اختباراً على MySQL 8 و68 على MariaDB 11، منها 11 اختباراً حياً للتنبيهات على كل منهما. على PostgreSQL لا يطابق المرشّح أي اختبار (0) |
| `just mem` | لم يُشغَّل: ملف المسار لا يطلبه، ومسار الاستعلام لم يُمس |
| فحص بالعين في متصفح | لم يُجرَ. الشاشة لم يتغير شكلها، والتحقق باختبارات الرسم على الخادم فقط |

## الافتراضات والأسئلة المفتوحة
* «أسماء الفلاتر المضبوطة» فُهمت على أنها كائن من اسم الفلتر إلى اسمه المعروض، كما في مثال العقد `{ "day": "اليوم" }`. فلتر حُذف من اللوحة لا يظهر.
* خارج العقد ولم يُغيَّر: محرر التنبيه عند تعديل تنبيه محفوظ ما زال يقرأ كل اللوحات (`useEditorData`). صار الرد يحمل `dashboard_id`، فيمكن أن يقرأ لوحة التنبيه وحدها.
