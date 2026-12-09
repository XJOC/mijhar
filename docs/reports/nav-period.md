# تقرير: nav-period

المسار: `track/nav-period` (الخطة 2.26: فلتر الفترة الجاهز والتواريخ النسبية في كل تشغيل).

## ما تغيّر
* `crates/bi-server/src/dates.rs`: `Relative::MonthEnd(N)` لـ`@month_end:N` (N من 1 إلى 24، ولا 0 لأن الشهر الجاري لم ينتهِ). `months_back` مشتركة بين `@month` و`@month_end`.
* `crates/bi-server/src/query/filters.rs`: `resolve_today` (الدالة الوحيدة التي تستدعيها المسارات قبل الكاش والقالب، بتوقيت `REPORTS_UTC_OFFSET`). `pairing_is_valid` انتقلت إلى `bi-store` لتشاركها أداة النقل.
* `crates/bi-server/src/routes/widgets.rs`: `Target::resolve`؛ `run` تحسب القيم قبل مفتاح الكاش، وتصدير CSV مثلها.
* `crates/bi-server/src/routes/export/mod.rs`: تصدير بطاقة واحدة (XLSX) ولوحة كاملة؛ اليوم يُقرأ مرة واحدة للوحة كلها، وورقة "عن الملف" تكتب التواريخ المحسوبة لا الكلمات.
* `crates/bi-server/src/routes/drill.rs`، `preview.rs`: الصفوف (JSON وCSV) ومعاينة المحرر.
* `crates/bi-server/src/routes/public/run.rs` و`page.rs`: الرابط العام يحسب قبل الكاش، والصفحة تعرض للزائر التواريخ المحسوبة. `admin/public_links.rs`: الإنشاء يقبل النسبي ويحفظه كما كُتب (فيتحرك الرابط) ويرفض الخاطئ بـ422.
* `crates/bi-store/src/json_fields.rs`: `DashboardFilter.range_to` (اختياري، يُحذف من JSON إن غاب، و`deny_unknown_fields` باقٍ)، و`pairing_is_valid` بقواعد العقد.
* `crates/bi-server/src/routes/admin/dashboards.rs` (+ `range_to_tests.rs`): `422 invalid_input` لكل اقتران خاطئ، و`range_to` يظهر في ردود اللوحة.
* `tools/metabase-import/src/classify.rs` و`field_filter/condition.rs` و`dashboard_filters.rs`: طرفا نطاق تاريخ Field Filter يحملان `RangeEnd`، والأداة تكتب `range_to` على أول نطاق في اللوحة وحده (العقد يسمح باقتران واحد)، وتتخطاه إن لم يصلح.
* `frontend/src/features/dashboards/period.ts` و`PeriodChip.tsx` (جديدان) و`FilterBar.tsx`: الشريحة أول الشريط مكان الفلترين، والفترات الجاهزة تُطبَّق فوراً، وفترة خاصة بتاريخين وزر وEnter، وجوال نافذة من الأسفل. الرابط يحمل القيم النسبية (`date_from=@day:29&date_to=@day:0`)، والقيمتان المطابقتان لفترة جاهزة تُقرآن اسمها وغيرهما "فترة خاصة" بتواريخه. التواريخ المعروضة يحسبها المتصفح بتاريخه.
* `frontend/src/features/editor/filterInput.ts` و`FilterRow.tsx` و`FilterWorkbench.tsx` و`useFilterDrafts.ts` و`RangeToField.tsx` (جديد): خيار "يكمل فترة مع" بقائمة الفلاتر الصالحة فقط، وسطر الشرح يقول إن النهاية تشمل آخر يوم، وفحص قبل الحفظ بقواعد الخادم.
* `frontend/src/api/types.ts`، `frontend/src/i18n/ar.json` و`en.json`: `range_to` ومفاتيح `period.*` و`filters.range_*` في الملفين معاً.
* `DESIGN.md`: قسم "Period filter" بالقاعدة كما بُنيت، وحذف سطر "After v1: the segmented period control".
* `docs/progress.md` و`docs/reports/nav-period.md` و`docs/reports/nav-period/*.png`.
* اختبارات: `dates.rs` و`filters.rs` و`cache.rs` (مفتاحا اليوم وغداً)، `widgets.rs` (النسبي قبل مفتاح الكاش)، `public/relative_tests.rs`، `preview.rs`، `export/tests.rs`، `drill_tests.rs`، `json_fields.rs`، واختبار الأداة على تثبيت موجود (`tests/import.rs`)، و`period.test.ts` و`FilterBarPeriod.test.tsx` و`filterInput.test.ts`.

## ملاحظات على ما بُني
* "التصدير بأنواعه": CSV وXLSX (بطاقة ولوحة) يحسبهما الخادم. PDF يُبنى في المتصفح ويستدعي `/widgets/:id/run`، فيمر بالدالة نفسها.
* تكلفة الأداء: حساب التواريخ تحويل نص لكل قيمة، بلا استعلام إضافي ولا ذاكرة تُحفظ.
* لم أضف حالة نسبية إلى `mem-load.sh`: نص السكربت خارج ملفات المسار.

## ملفات خارج المسار تحتاج مسار متابعة (لم أعدّلها)
1. **تظهر `@day:29` نصاً في ثلاثة أماكن**: سطر الفلاتر في لوحة التصدير وفي ترويسة صفحات PDF (`features/export/filterText.ts`)، وشرائح الفلاتر المجمّدة في قائمة الروابط العامة ولوحة المشاركة (`features/public/frozenFilters.ts`، `features/admin/links/LinkRow.tsx`). الحل سطران لكل مكان: `resolveDate(value, new Date())` من `features/dashboards/period.ts` لقيمة فلتر `date` قبل العرض. ورقة XLSX "عن الملف" صحيحة (الخادم يكتب التواريخ).
2. **`scripts/mem-load.sh` معطّل على main** منذ `nav-store`: يرسل `"layout":"seamed"` عند إنشاء اللوحة فيردّ الخادم `422`. شغّلت الفحص من نسخة في مجلد مؤقت حُذف منها `layout` وحده، بلا أي تغيير آخر، ولم أعدّل السكربت في المستودع.

## نتائج الفحوص
* `just check` كاملاً (check-rules وfmt وclippy وcargo test وtypecheck وlint وvitest وbuild): نجح بعد `git merge main`.
* `just test-db` (`MYSQL_PORT=33546 MARIADB_PORT=33547 POSTGRES_PORT=33549`): نجح على MySQL 8 وMariaDB 11 وPostgreSQL 17، وحُذفت الحاويات.
* `just mem` (مقياس macOS، المنفذ 8214، MySQL مؤقتة على 33548، 216 طلباً، هدوء 60 ثانية؛ الحد الرسمي يُقاس على Linux بـ`just mem-linux` ولم أشغّله):

  | | بعد البدء | بعد الحمل | بعد الهدوء |
  | --- | --- | --- | --- |
  | قبل (`main` عند 397863d) | 13.4 MB | 84.1 MB | 13.2 MB |
  | بعد (هذا المسار) | 13.8 MB | 63.2 MB | 13.2 MB |

  RSS بعد الهدوء متساوٍ (13.2 MB). ذروة الحمل متغيرة بين تشغيلين على macOS ولا تدل على أثر. `peak (VmHWM)` غير متاح خارج Linux.
* لقطات الشاشة في `docs/reports/nav-period/`: `chip-closed-1440.png` و`chip-open-1440.png` و`chip-closed-390.png` و`chip-open-390.png`، و`chip-last-month-1440.png` (بعد اختيار "الشهر الماضي": الرابط `date_from=@month:1&date_to=@month_end:1`). التُقطت بعد تحميل الخطوط من قاعدة SQLite مؤقتة ومشروع وهمي (`shop`)، ولوحة بفلتري تاريخ مقترنين أنشأتهما عبر واجهة الإدارة. طلب `@day:6..@day:0` على قاعدة التجربة أعاد 7 صفوف، و`@month:1..@month_end:1` أعاد 30 (نوفمبر)، و`@day:400` ردّ `422`.

## افتراضات وأسئلة مفتوحة
* "كل الوقت" هي القيمتان الفارغتان، فلوحة تُفتح بلا معاملات في الرابط تُفتح "كل الوقت" لا "آخر 30 يوماً". إن أراد المالك فترة افتراضية فهي قرار جديد (قيمة افتراضية للفلتر).
* قيمة واحدة فارغة والأخرى معبأة تُقرأ "فترة خاصة" وتُكتب "من …" أو "حتى …".
* اليوم في المتصفح (للعرض) واليوم في الخادم (`REPORTS_UTC_OFFSET`، للحساب) قد يختلفان بضع ساعات حول منتصف الليل إن اختلف توقيت المتصفح عن توقيت الخادم؛ الأرقام تتبع الخادم وتاريخ الشريحة يتبع المتصفح.
* مفتاح الكاش في المتصفح يحمل الكلمات النسبية، فلوحة تبقى مفتوحة عبر منتصف الليل تعيد القيم القديمة حتى يُعاد التحميل.
* النهاية في الفترات الجاهزة تشمل آخر يوم، لأن SQL أدوات Metabase المنقولة تكتب `< to + INTERVAL 1 DAY`. أما لوحات SQL التي يكتبها صاحبها بـ`< {{date_to}}` فعليه أن يكتب `<=`.
