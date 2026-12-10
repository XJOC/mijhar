# تقرير مسار fix-release

مسار إصلاح صغير قبل إصدار 2.0.0: عيب واحد في المنشئ، والتحقق من سكربت حمل الذاكرة، وقياس الذاكرة على macOS وLinux. لا ميزة جديدة ولا مكتبة جديدة.

## 1. العيب: سؤال فيه تلخيص وترتيب بعمود عادي

**ما يحدث:** سؤال من المنشئ فيه تلخيص (تقسيم أو مقياس) ومعه ترتيب بعمود عادي يُحفظ بنجاح (201)، ثم يفشل كل تشغيل له على MySQL.

**السبب:** `validate` في `bi-store` كان يقبل `sort[].by` مرجعَ عمود حتى مع وجود تلخيص (قرار مسار `builder-store`: العقد لم يذكر الرفض صراحة في قائمة المرفوضات). فيكتب `generate_sql` لمن لا يكتب SQL مثلاً:

```sql
SELECT CAST(DATE_FORMAT(`orders`.`created_at`, '%Y-%m-01') AS DATE) AS `month`,
       COUNT(*) AS `total`
FROM `orders`
GROUP BY CAST(DATE_FORMAT(`orders`.`created_at`, '%Y-%m-01') AS DATE)
ORDER BY `orders`.`created_at` ASC
```

جرّبت الأشكال على حاوية MySQL 8.4.13 (`sql_mode` الافتراضي فيه `ONLY_FULL_GROUP_BY`):
* تقسيم بعمود وترتيب بعمود آخر: `ERROR 1055`.
* تقسيم شهري وترتيب بالعمود نفسه بلا تقسيم: `ERROR 1055`، لأن `GROUP BY` يحمل تعبير الشهر لا العمود.
* مقياس بلا تقسيم وترتيب بعمود: يمر في MySQL، ويرفضه MariaDB 11.4 حين يُفعَّل `ONLY_FULL_GROUP_BY` (`ERROR 1140`).
* الترتيب باسم النتيجة يمر في كل الحالات، ومنها اسم نتيجة يساوي اسم عمود (`AS created_at` ثم `ORDER BY created_at`).

**الإصلاح (في المصدر):** `check_sort` في `crates/bi-store/src/builder/validate.rs` يرفض الترتيب بعمود عادي متى وُجد تلخيص، بالقاعدة `NotAllowed` على `sort[i].by`. هذا نص العقد (القسم 8: "`{ "result": "<as>" }`، أو مرجع عمود حين لا تلخيص")، وهو ما يفعله المتصفح حرفياً (`sort[0].by:not_allowed` في `validateRefs.ts`). و`generate_sql` يسأل `validate` أولاً، فلا يكتب هذا SQL بعد اليوم، لا للحفظ ولا للمعاينة. أداة النقل تستعمل `validate` نفسها، وهي تحوّل ترتيب Metabase في التلخيص إلى أسماء النتائج أصلاً، فلا يتغير ما تنقله. نص SQL لكل سؤال مقبول لم يتغير (`cases.json` كما هو).

**PostgreSQL:** لا ينطبق. الخادم لا يكتب SQL المنشئ لقاعدة غير MySQL (`source_kind_unsupported`، اختبار `no_sql_is_written_for_a_database_that_is_not_mysql`)، والواجهة لا تعرض المنشئ إلا لقواعد `mysql`.

**الاختبارات (كُتبت أولاً وفشلت قبل الإصلاح، والخادم ردّ 201):**
* `crates/bi-store/tests/builder_refs.rs`: `a_summary_sorts_by_its_results_and_never_by_a_plain_column` (أربعة أشكال تلخيص × عمود جدول وعمود آخر وعمود محسوب، وترتيب بنتيجة بجانبه لا ينقذه، والترتيب بالنتائج وحدها مقبول). حلّ محل `the_contract_leaves_a_plain_column_sort_open_when_there_is_a_summary` الذي كان يثبّت العيب نفسه؛ لم يُحذف فحص، بل انقلب ما يثبّته.
* `crates/bi-store/tests/builder_sql.rs`: `a_summary_sorted_by_a_plain_column_gets_no_sql`.
* `crates/bi-server/src/routes/build_tests/cards.rs`: `a_summary_sorted_by_a_plain_column_is_not_saved` (البنّاء والمدير يأخذان 422 `invalid_input` عند الحفظ، والمعاينة 422).
* تحقق حي: `the_cases_run_and_the_translated_questions_return_the_same_rows` (أداة النقل، `live-db`) على MySQL 8.4 بعد الإصلاح: كل حالات `cases.json` (142 تشغيلاً) تعمل مع `ONLY_FULL_GROUP_BY`.

**بطاقة محفوظة قبل الإصلاح بهذا الشكل:** تبقى تُقرأ وتُعرض (القراءة لا تمر بـ`validate`)، وتشغيلها يفشل كما كان. حفظها من جديد يرد 422 حتى يُغيَّر ترتيبها. لا يصنعها المتصفح ولا أداة النقل، فلا تأتي إلا من طلب API مباشر.

## 2. `scripts/mem-load.sh`

لم يلزم تعديل. `"layout"` حُذف من أجسام اللوحات في `19de30c`، وشكل المجلد والبطاقة بعد الفصل في `f8822c8`، وكلاهما في `main` قبل هذا المسار. `just mem` و`just mem-linux` أنشآ اللوحتين بـ201 وأجابت كل الفئات كما يُتوقع (216 طلباً، 110 تشغيلات للمحرك، 20 إصابة كاش) في كل تشغيل أدناه.

## 3. الذاكرة (الحد 50 MB بعد 60 ثانية هدوء)

### `just mem` على macOS (`PORT=8251`، MySQL 8.4 مؤقتة على 33581 مبذورة بـ`scripts/mem-seed.sql`)
البدء 13.7 MB، بعد الحمل 83.0 MB، بعد الهدوء **27.6 MB**: نجح (`OK`). macOS لا يعطي `VmHWM`، فالذروة المسجلة هي قراءة ما بعد الحمل. الرقم مؤشر فقط، والحكم الرسمي على Linux.

### `just mem-linux` (Docker على Mac، Linux aarch64، الحالة `arena2` كما تُشحن الصورة)

| التشغيل | البدء | الذروة (VmHWM) | بعد الحمل | بعد الهدوء | anon / file | النتيجة |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 11.8 | 85.6 | 57.3 | **56.1** | 41.6 / 14.6 | يفشل |
| 2 | 11.4 | 82.7 | 59.0 | **59.0** | 44.4 / 14.6 | يفشل |
| 3 | 11.3 | 78.7 | 59.7 | **59.7** | 45.1 / 14.6 | يفشل |

**الحد الرسمي يفشل في التشغيلات الثلاثة (56.1 إلى 59.7 MB).** هذا المسار لا يمس مسار التشغيل (تعديله في `validate` وحده، والحمل لا يرسل سؤال منشئ)، فالتجاوز موجود في `main` قبله.

قياسات تشخيص إضافية، لا تُحتسب:
* بلا فئات Excel (`xlsx` و`xlsxcut` و`dashx`، بتعديل مؤقت للسكربت أُعيد بعده ولم يُحفظ): 65.1 و63.6 MB بعد الهدوء. فتصدير Excel ليس السبب.
* الحالة `trim` (`MALLOC_TRIM_THRESHOLD_`): 55.4 MB. فما يبقى ليس ذاكرة حرة يكفي ردّها من رأس الـheap.
* آخر قياس Linux ناجح: `mem-argon2` في 9 ديسمبر (32.1 إلى 36.0 MB). بعده دخلت الحمل فئتا Excel (`4bb3fb4`) والرابط العام (`273ab0b`)، ودُمجت ميزات كثيرة في الخادم، ولم يُشغَّل `mem-linux` في أي منها (`share-xlsx` و`share-links` قاسا على macOS فقط).
* على macOS قست عند نقاط من اليوم: `a307c08` 14.2، و`3d5f5dc` 14.2، و`5fa3d16` 14.9، و`ef074dd` 25.2 (و27.6 على فرعي). الفرق في كود الخادم بين `5fa3d16` و`ef074dd` نص ترويسة CSP ودالة حرف أيقونة التبويب ورقم الإصدار فقط، فلا يفسّر 10 MB. قراءات macOS هنا متذبذبة ولا تُنسب إلى commit.

## ما تغيّر، ملفاً ملفاً
* `crates/bi-store/src/builder/validate.rs`: `check_sort` يرفض الترتيب بعمود عادي مع تلخيص (`NotAllowed` على `sort[i].by`)، والتعليق يذكر السبب.
* `crates/bi-store/tests/builder_refs.rs`: الاختبار المقلوب أعلاه.
* `crates/bi-store/tests/builder_sql.rs`: المولّد لا يكتب SQL لهذا الشكل، ويكتب ``ORDER BY `month` ASC`` لترتيب بالنتيجة.
* `crates/bi-server/src/routes/build_tests/cards.rs`: الحفظ (البنّاء والمدير) والمعاينة ترد 422.
* `docs/progress.md`: سطر المسار.
* `docs/reports/fix-release.md`: هذا التقرير.

## الفحوص
* `cargo test -p bi-store --test builder_refs --test builder_sql` و`cargo test -p bi-server a_summary_sorted_by_a_plain_column`: فشلت الثلاثة قبل الإصلاح ونجحت بعده.
* `cargo test -p metabase-import --features live-db builder_cases` على MySQL 8.4.13: نجح (اختباران).
* `just check` على الفرع قبل دمج `main`: نجح. `check-rules` نجح، و`cargo fmt` و`clippy -D warnings` نظيفان، و`cargo test --workspace` 1601 اختباراً بلا فشل، و`typecheck` و`lint` نظيفان، و`vitest` 245 ملفاً و1891 اختباراً، و`build` نجح.
* `just check` بعد دمج `main` (`36d86bf`، ومعه `sec-v2`؛ التعارض الوحيد سطر في `docs/progress.md` وأُبقي الطرفان): نجح (خروج 0). `check-rules` نجح، و`fmt` و`clippy` نظيفان، و`cargo test --workspace` 1611 اختباراً بلا فشل، و`typecheck` و`lint` نظيفان، و`vitest` 245 ملفاً و1891 اختباراً، و`build` نجح.
* `just mem`: نجح على macOS (أعلاه). `just mem-linux`: **يفشل الحد** (أعلاه).
* `just test-db` كاملاً: لم يُشغَّل؛ شغّلت اختبار المنشئ الحي وحده لأن الإصلاح لا يمس المحرك.

## التنظيف
حُذف `target/release` بعد القياس، وحُذفت حاويتا MySQL وMariaDB المؤقتتان، وصورة `mijhar-fix-release-memcheck` وطبقاتها، وصور `node:22.23.4-trixie-slim` و`rust:1.100.1-slim-trixie` و`debian:13.2-slim` التي سحبها البناء. **تنبيه:** أربع صور بلا اسم (`<none>`) كانت موجودة قبل المسار حُذفت معها: سحبُ الصورتين الأساسيتين أعطى اسماً لصورتين منها (`391b75c3f92c` و`be1e2a3dc2c4`)، والاثنتان الأخريان (`063ca6765db8` و`54937dac80a8`) طبقتان تحت طبقاتي. كانت معلقة بلا حاوية تستعملها، والأرجح أنها بقايا `mem-linux` سابق. لم ألمس `mysql:8.4` ولا `mariadb:11.4` ولا `postgres:17` ولا حاوية `mijhar-trial-db-mariadb-1`. حُذف worktree التشخيص المؤقت (`fix-release-probe`).

## الافتراضات والأسئلة المفتوحة
1. **الذاكرة على Linux فوق الحد (56 إلى 60 MB).** يلزم مسار قياس قبل إعلان 2.0.0 بالحد الرسمي، أو قرار من المالك. البداية المقترحة: `mem-linux` على commits بين `mem-argon2` (9 ديسمبر) و`main`، مع إزالة فئة الرابط العام من الحمل مرة لعزلها، وعلى amd64 إن أمكن (القياس هنا aarch64).
2. **الرفض أشد من MySQL في حالة واحدة:** ترتيب بعمود هو نفسه عمود تقسيم بلا تقسيم زمني يعمل في MySQL، ويُرفض الآن. هذا ما يقوله العقد ويفعله المتصفح، والبديل المكافئ (الترتيب باسم النتيجة) متاح دائماً.
