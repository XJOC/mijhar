# تقرير إغلاق: share-xlsx

تصدير Excel للبطاقة وللوحة (الخطة 2.24، مطابقة Metabase البند 7). الخادم يكتب الملف صفاً صفاً بـ`rust_xlsxwriter` على ملفات مؤقتة، والواجهة تضيف "Excel" إلى قائمة التنزيل ولوحة التصدير. وفي الشريحة 0 أُصلحت سياسة المحتوى حتى يعمل زر PDF على الخادم الحقيقي.

## الخلاصة

* **PDF على الخادم الحقيقي يعمل الآن.** جرّبته بمتصفح Chromium على خادم `mijhar` (بناء debug يقرأ `frontend/dist`) على 8181: ضغط "تصدير PDF" نزّل `مبيعات الشهر.pdf`، والترويسة الجديدة `script-src 'self' 'wasm-unsafe-eval'`. لا `unsafe-eval`.
* **Excel:** `POST /widgets/:id/export.xlsx` و`POST /dashboards/:id/export.xlsx` بكل بنود العقد. الملف يبدأ بتوقيع ZIP، وفحصت محتواه بـ`unzip -p` (مقتطف أدناه).
* الاختبار على MySQL 8 وMariaDB 11 وPostgreSQL 17 (`just test-db`) نجح كاملاً.

## ما تغيّر ملفاً ملفاً

الإعدادات والتبعيات:
* `Cargo.toml`: سطر `rust_xlsxwriter` بلا الميزات الافتراضية ومعه `constant_memory`. `Cargo.lock` تبعاً.
* `scripts/approved-deps.txt`: سطر `cargo rust_xlsxwriter`.
* `crates/bi-engine/Cargo.toml`: `rust_xlsxwriter` تبعية إنتاج، و`tempfile` للاختبارات.
* `crates/bi-server/Cargo.toml`: `tempfile` انتقلت من تبعيات الاختبار إلى الإنتاج (مجلد التصدير المؤقت).

المحرك `crates/bi-engine/src/`:
* `xlsx/mod.rs` (جديد): `Book` (المصنّف ومجلده المؤقت)، وأسماء الأوراق (31 وحدة UTF-16، `[ ] : * ? / \` تصير `-`، المكرر " (2)"، "History" وأقواس الاقتباس الفردية).
* `xlsx/sheet.rs` (جديد): `Sheet`، الورقة التي تُكتب صفاً صفاً. صف واحد فقط في الذاكرة، وصف لا يتسع يسقط كاملاً كما في CSV. قواعد الخلايا من العقد.
* `xlsx/overview.rs` (جديد): ورقة "عن الملف" تُنشأ أولاً فارغة لتبقى الأولى، وتُملأ بعد تشغيل البطاقات.
* `xlsx/tests.rs` و`xlsx/unzip.rs` (جديدان): 14 اختباراً، ومعها قارئ ZIP وinflate صغير في الاختبارات فقط (لا مكتبة قراءة).
* `xlsx/live.rs` (جديد): الأنواع الحقيقية من MySQL وMariaDB وPostgreSQL إلى خلايا (`just test-db`).
* `limits.rs`: `Cell::Date` و`Cell::DateTime` (نص بالصيغة نفسها، تفرق عنه خلية Excel).
* `csv.rs` و`json.rs`: يكتبان الخليتين الجديدتين كنص كما كان.
* `mysql/types.rs` و`postgres/temporal.rs` و`postgres/types.rs`: `DATE` و`DATETIME` و`TIMESTAMP` (وفي PostgreSQL `date` و`timestamp` المحدودان) تخرج خلايا تاريخ. `timestamptz` يبقى نصاً لأن الخلية لا تحمل منطقة زمنية. قيمة لا يقبلها Excel (مثل `0000-00-00`) تبقى نصاً.
* `executor.rs`: `Sink` (مخزن بصيغة، أو `Sheet` يملكه المستدعي)، و`execute_sheet`. `Writer` صار يحمل الورقة.
* `mysql/read.rs` و`postgres/read.rs` و`source.rs` و`explorer.rs`: تمرير `Sink` بدل `Format`.
* `error.rs`: `ExportUnwritable` (`export_unwritable`). `lib.rs`: `pub mod xlsx`.

الخادم `crates/bi-server/src/`:
* `assets.rs`: `script-src 'self' 'wasm-unsafe-eval'` في `CSP`، و`application/wasm` لامتداد `wasm`، واختباران وتحديث اختبار الترويسة. و`tests/fixtures/dist/assets/engine-0a1b2c3d.wasm` ملف اختبار من 8 بايت.
* `error.rs`: `ExportBusy` (429) و`ExportTimeout` (504) و`ExportAllFailed` (422)، ودالة `code()` يحتاجها تقرير البطاقات الفاشلة، و`export_unwritable` (500).
* `query/exports.rs` (جديد): خانة واحدة (`Semaphore`) لمصنّف اللوحة، ومجلد التصدير، وسقف 120 ثانية، وسقف 64 MB (حقلان عامان حتى تضبطهما الاختبارات).
* `query/mod.rs`: `run_logged_sheet`، و`count_headers` (`X-Row-Count` و`X-Truncated` لكل تصدير، وCSV يستعملها).
* `state.rs`: حقل `exports`.
* `routes/widgets.rs`: `Target::execute_sheet`، ودالة `run_context` يشترك فيها التنفيذان (الشريحة 2: بلا تكرار).
* `routes/mod.rs`: المساران.
* `routes/export/mod.rs`: المعالجان `widget` و`dashboard`.
* `routes/export/cards.rs`: اختيار البطاقات (تبويب تبويباً، ثم الموضع)، وتشغيلها واحدة بعد أخرى، وحد المساحة.
* `routes/export/file.rs`: المجلد المؤقت، والضغط في `spawn_blocking`، والرد من الملف قطعاً من 64 KB، والحذف في كل نهاية.
* `routes/export/report.rs`: ترويسة `X-Export-Report` (JSON بنسبة مئوية حتى 4 KB، العناوين 60 حرفاً)، واسم الملف.
* `routes/export/about.rs` و`words.rs`: محتوى "عن الملف" وجمله العربية في مكان واحد.
* `routes/export/tests.rs` (7 اختبارات بلا قاعدة) و`live_tests.rs` (5 اختبارات على قاعدة حقيقية). وفي الملفات الأخرى اختبارات وحدة: `file.rs` (5: النهايات كلها)، و`report.rs` (4)، و`words.rs` و`about.rs` و`exports.rs`.

الواجهة `frontend/src/`:
* `api/types.ts` و`api/client.ts`: `DashboardExportRequest` و`ExportReport`، و`apiDownload` يقبل `signal` لإلغاء التصدير.
* `features/export/xlsx.ts` و`xlsxReport.ts` (جديدان): تنزيل مصنّف اللوحة، وقراءة `X-Export-Report`، وتحويل الفاشل والمقطوع إلى سطور الشريط.
* `features/export/fileName.ts`: اسما ملفي Excel. `useExportJob.ts`: `ExportFormat` وحقل `sheets`. `pdf/job.ts`: `sheets: 0`.
* `features/export/ExportPanel.tsx`: "PDF | Excel" وآخر اختيار يبقى طوال الجلسة، وتعطيل Excel حين لا بطاقة استعلام في النطاق. `ReceiptStrip.tsx` و`useDashboardExport.ts`: حالات Excel (يجري بالثواني، جاهز، ناقص، فشل).
* `features/dashboards/exportXlsx.ts` (جديد)، و`useCardExport.ts` و`cardTools.ts` و`CardReceipt.tsx` و`WidgetHeader.tsx` و`WidgetCard.tsx` و`DashboardHeader.tsx`: "Excel" في قائمة التنزيل (ثلاثة صفوف: CSV وExcel وPDF) وإيصال البطاقة.
* الاختبارات: `xlsx.test.ts` و`xlsxReport.test.ts` جديدان، و`ReceiptStrip.test.tsx` و`cardTools.test.tsx` و`DownloadMenu.test.tsx` محدَّثة.
* `i18n/ar.json` و`en.json`: رموز `export_busy` و`export_timeout` و`export_all_failed` و`export_too_large` و`export_unwritable`، ومفاتيح قائمة التنزيل ولوحة التصدير والشريط وجموع `export.sheets` و`strip.seconds`.

السكربتات:
* `scripts/mem-load.sh` و`mem-check.sh`: صنفان في خليط الحمل (`xlsx` وصف `xlsxcut`، بطاقة واحدة)، وتصدير لوحة من 5 بطاقات بـ5,000 صف يجري أثناء الحمل.

`docs/reports/share-xlsx/*.png`: صور التحقق (أدناه).

## الفحوص (البند د)

* `just check` كاملاً بعد `git merge main`: نجح (exit 0). فيه: check-rules (واختباره الذاتي)، `cargo fmt --check`، `cargo clippy -D warnings`، 1019 اختبار Rust، `npm run typecheck`، `npm run lint`، 1192 اختبار vitest (133 ملفاً)، `npm run build`. بنيت في `target/` الخاص بالمسار.
* `just test-db` (`MYSQL_PORT=33521 MARIADB_PORT=33522 COMPOSE_PROJECT_NAME=mijhar-share-xlsx`): نجح على MySQL 8 وMariaDB 11 وPostgreSQL 17، وفيه ثلاثة اختبارات `xlsx` حية (نوعان لـMySQL وMariaDB وواحد لـPostgreSQL) وخمسة اختبارات للمسارين.
* `just mem`: لم أستعمل الأمر نفسه؛ شغّلت خطواته: `cargo build --release -p bi-server` ثم `scripts/mem-check.sh` بـ`PORT=8181` وMySQL 8.4 مؤقتة على 33523 (الحاوية `mijhar-xlsx-mem-mysql`) و`QUIET_SECONDS=20`. القياس على macOS، فهو اتجاه لا الحد الرسمي (الحد الرسمي على Linux بهدوء 60 ثانية، ولم يُشغَّل `just mem-linux`).
* الفحص اليدوي للملف (`unzip -p`) وصور الأوراق: أدناه.
* اختبار فاشل أولاً: في الشريحة 0 (الـCSP) فشلت الاختبارات الثلاثة قبل التعديل، ثم نجحت. وفي الكاتب والمسارين كتبت الاختبارات مع الكود في الجلسة نفسها لا قبله، فلم أُثبت فشل كل اختبار أولاً. الاختبارات الحية كشفت أمرين: `SLEEP` ممنوعة من الحارس (غيّرت استعلام البطاقة البطيئة)، وبطاقة قُطعت بسقف المساحة كانت تترك فتات مساحة تعمل بها البطاقة التالية بدل أن تُترك (أُصلح، واختباره `a_card_past_the_workbooks_room_is_cut_and_the_next_is_left_out`).

## الأداء

* **الملف التنفيذي** (بناء release، من دون الواجهة المضمَّنة في الحالتين حتى تكون المقارنة عادلة): قبل المكتبة 16,232,992 بايت، وبعدها 17,831,136 بايت. الزيادة 1,598,144 بايت (نحو 1.5 MB؛ تقدير الخطة 1.4 MB). ومع الواجهة المضمَّنة (`frontend/dist`) صار الملف 24,089,728 بايت، والفرق من الواجهة وملف WASM (نحو 4.5 MB) لا من المكتبة.
* **الذاكرة (RSS، macOS، خليط الحمل نفسه: 100 تشغيل بطاقة و40 قائمة قيم و10 تسجيلات دخول، والبعد الثاني يضيف 15 مصنّف بطاقة ومصنّف لوحة من 5 بطاقات بـ5,000 صف):**

| | قبل (بلا Excel) | بعد (مع Excel) |
| --- | --- | --- |
| بعد التشغيل | 12.4 MB | 12.5 MB |
| بعد الحمل مباشرة | 56.9 MB | 72.8 MB |
| ذروة عينة كل 0.1 ثانية | غير مقيسة | 74.5 MB |
| بعد 20 ثانية هدوء | 11.5 MB | 12.6 MB |

  الحد (50 MB) يُحكم بعد الهدوء: 12.6 MB. الفرق عند الذروة (نحو 16 MB فوق القاعدة) من 15 مصنّفاً متزامناً تتقدم معها 100 طلب في الخليط، ولا يبقى.
* **ثبات الذاكرة مع حجم الملف** (طلب واحد في كل مرة على خادم دافئ): الذروة بعد `csvcut` (8 MB) و`xlsx` (8,000 صف) و`xlsxcut` (قطع عند 8 MB، نحو 77 ألف صف، ملف 1.5 MB) ومصنّف لوحة (5×5,000 صف، 5.4 MB من XML) بين 28 و38 MB، من دون نمو من طلب إلى طلب. صف واحد في الذاكرة، والباقي في الملفات المؤقتة.
* **الزمن:** مصنّف اللوحة (5 بطاقات بـ5,000 صف + بطاقة فاشلة) 3.3 ثانية على بناء debug، من الطلب إلى آخر بايت، ومعه الضغط. بناء release أسرع.
* **القرص:** اختبار يعدّ ما في مجلد التصدير بعد كل نهاية: نجاح (والجسم يُقرأ كاملاً)، وفشل قبل الرد، وبطاقات كلها فاشلة، وسقف الزمن، وعميل ينقطع قبل قراءة الجسم. كلها تعود إلى صفر. والخانة الواحدة تتحرر في كل حالة.

## الفحص اليدوي للملف

مصنّف لوحة "مبيعات الشهر": 5 بطاقات `SELECT id, label, amount FROM big WHERE id <= 5000` وبطاقة فاشلة (جدول غير موجود) وبطاقة عنوان. الرد 200 و`X-Export-Report` يحمل `{"sheets":6,"failed":[{"id":6,"title":"بطاقة معطلة","code":"query_failed"}],"truncated":[]}`.

`unzip -l`: 15 جزءاً، ورقة "عن الملف" ثم "الطلبات 1" إلى "الطلبات 5". من `unzip -p board.xlsx xl/worksheets/sheet2.xml` (الورقة من اليمين لليسار، الصف الأول عريض ومثبَّت، والعدد خلية رقمية، والنص نصاً):

```xml
<sheetView rightToLeft="1" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>
<cols><col min="1" max="1" width="6.7109375" customWidth="1"/><col min="2" max="2" width="40.7109375" customWidth="1"/>…
<row r="1"><c r="A1" s="1" t="inlineStr"><is><t>id</t></is></c>…</row>
<row r="2"><c r="A2"><v>1</v></c><c r="B2" t="inlineStr"><is><t>row-00000001-xxxx…</t></is></c><c r="C2"><v>1.25</v></c></row>
```

وفي `xl/worksheets/sheet1.xml` ("عن الملف") الأسطر: العنوان، وقت التصدير، من صدّر، الفلاتر، ثم جدول (الورقة، التبويب، الصفوف، ملاحظة) بخمسة أسطر لها 5000 صف، وسطر البطاقة الفاشلة بلا عدد وبملاحظة "تعذّر تشغيل البطاقة"، وآخر سطر "بطاقة نص أو عنوان واحدة لا تُصدَّر".

الصور (`docs/reports/share-xlsx/`، وكلها مأخوذة من الخادم الحقيقي على 8181):
* `sheet-1-about.png`: ورقة "عن الملف" (`qlmanage -t`).
* `sheet-2-card.png`: أول ورقة بطاقة (نسخة مؤقتة من الملف قُدِّمت فيها الورقة الثانية في `workbook.xml` لأن `qlmanage` يعرض الأولى وحدها). `qlmanage` لا يدعم اتجاه اليمين لليسار، فالأعمدة تظهر من اليسار؛ الاتجاه في `rightToLeft="1"` أعلاه.
* `panel-excel.png`: لوحة التصدير بـExcel مختاراً. `strip-running.png`: الشريط أثناء التجهيز ("ثانيتان حتى الآن"، التقطته بتأخير الطلب 4.5 ثانية). `strip-partial.png`: الشريط "نُزّل الملف، لكنه ناقص" مع البطاقة الفاشلة. `card-menu.png`: قائمة التنزيل بثلاثة صفوف.

## الافتراضات والأسئلة المفتوحة

1. **مفتاح الفاشلة في التقرير:** كتبت `code` كما في الخطة (القسم 8)، بينما `docs/design/share.md` يكتب `cause` في الجملة نفسها. الخطة المصدر. على المصمم توحيد النصين.
2. **لغة جمل الملف:** ورقة "عن الملف" وعناوينها وجمل أسباب الفشل فيها بالعربية دائماً (كلها في `routes/export/words.rs`)، مهما كانت لغة الصفحة، لأن الخادم لا يعرف لغتها. الصفحة تترجم الأسباب في الشريط من `errors.<code>` بلغتها.
3. **ترويسة التقرير فوق 4 KB:** تُقصّ العناوين عند 60 حرفاً، فإن بقيت أكبر سقطت الأسطر الأخيرة من القائمة الأطول. "عن الملف" تحمل كل البطاقات دائماً. لم أُضف مفتاحاً يقول كم سقط حتى لا أغيّر العقد.
4. **`tab_id` المحذوف** يُقرأ `null` (كل التبويبات)، لأن `Option` في `serde` يقبل غياب الحقل. العقد يكتبه صراحة، والواجهة ترسله دائماً.
5. **`timestamptz`** يبقى نصاً بصيغة `2024-05-06 04:08:09+00` لأن خلية Excel لا تحمل منطقة. وكذلك `TIME` (مدة في MySQL قد تتجاوز 24 ساعة) و`0000-00-00` وأي تاريخ لا يقبله Excel.
6. **سقف الخلية:** نص أطول من 32,767 وحدة (حد Excel) يُقصّ عندها بدل أن يفشل الصف، وصفحة تتجاوز 1,048,575 صفاً تُقطع وتُعدّ مقطوعة.
7. **مصنّف البطاقة وحدها** لا يأخذ خانة المصنّف الواحد (العقد يقصرها على اللوحة)، ويأخذ خانة الذاكرة كـCSV.
8. **سقف المساحة (64 MB):** البطاقة التي تُقطع بسبب المساحة نفسها تنهي المساحة، فالبطاقات بعدها تُترك بسبب `export_too_large`. اختبارها بسقف 2,000 بايت (حقل `exports.room`)، لأن 64 MB من الخلايا أثقل من أن يُولَّد في اختبار.
9. **الذاكرة على Linux:** لم يُقَس. الأرقام أعلاه من macOS (محرك تخصيص آخر)، وتشير إلى اتجاه فقط. يلزم `just mem-linux` قبل أي إصدار يحمل هذا المسار إن أراد المدير الحد الرسمي.
10. **معاينة المحرر** (`features/editor/`، ممنوعة عليّ) تستعمل `cardTools` نفسها، فيظهر فيها صف "Excel" لا يفعل شيئاً، كما يفعل صف PDF منذ `share-pdf`. إخفاؤهما من المعاينة تعديل في الملف الذي لا ألمسه.
11. **عداد الثواني** في الشريط يعدّ من وقت ظهور الشريط في المتصفح (لا من الخادم). إلغاء التصدير يوقف الطلب في المتصفح، والخادم يوقف بطاقاته حين ينقطع الرد.
12. **`DESIGN.md` و`docs/design/share.md`** لم أعدّلهما (خارج ملفاتي). قسم "Dashboard export" في `DESIGN.md` يحتاج سطراً لـExcel.
13. **التنظيف:** حاوية `mijhar-xlsx-mem-mysql` وخادم 8181 و`target/` تُزال بعد نجاح `--ff-only` مباشرة.
